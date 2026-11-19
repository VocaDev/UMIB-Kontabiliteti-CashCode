-- Kontix #108, part 1: documents, jobs and AI usage, the Storage bucket and its policies, and
-- add_document (upload step 2). Step 3 of #73 (notes/database.md, "Agreed in #73", row 3).
-- The worker (kontix_worker) reads documents and moves jobs; it never reaches the journal.

-- ---------------------------------------------------------------------------
-- companies.safe_limit: above this total an AI draft is never "safe" (the trigger is in part 2).
-- Each company sets its own; 1000 EUR is a starting value to confirm with an accountant.
-- ---------------------------------------------------------------------------
alter table public.companies
  add column safe_limit numeric(18,2) not null default 1000.00 check (safe_limit >= 0);
grant update (safe_limit) on public.companies to authenticated;  -- the admin policy of #52 applies

-- ---------------------------------------------------------------------------
-- documents: one uploaded file (photo or PDF). The file itself is in the Storage bucket
-- "documents" at {company_id}/{id}; storage_path keeps the bucket too, as the worker reads it.
-- ---------------------------------------------------------------------------
create table public.documents (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  storage_path text not null unique,
  file_name    text not null check (btrim(file_name) <> '' and length(file_name) <= 255),
  file_sha256  text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  mime_type    text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes   bigint not null check (size_bytes between 1 and 10485760),  -- at most 10 MB
  pages        int check (pages between 1 and 10),
  kind         text check (kind in ('invoice', 'receipt', 'z_report', 'bank_statement')),
  status       text not null default 'reading' check (status in ('reading', 'waiting', 'done', 'rejected')),
  uploaded_by  uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, file_sha256),  -- the same file twice in one company is rejected
  check (storage_path = 'documents/' || company_id::text || '/' || id::text)
);

create index documents_company_status_idx on public.documents (company_id, status);

-- ---------------------------------------------------------------------------
-- jobs: background work. Ids, type, status and an error code only, never document data.
-- ---------------------------------------------------------------------------
create table public.jobs (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  type       text not null check (type in ('read_document')),
  status     text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  target_id  uuid,  -- for read_document: documents.id
  error_code text check (error_code ~ '^[a-z0-9_]{1,64}$'),
  attempts   int not null default 0 check (attempts between 0 and 100),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, company_id)
);

create index jobs_queue_idx on public.jobs (created_at) where status in ('queued', 'running');

-- updated_at moves on every change, so a job left "running" by a stopped worker can be found.
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.touch_updated_at() from public, anon, authenticated, service_role;

create trigger jobs_touch_updated_at
  before update on public.jobs
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- ai_usage: AI reads per company per day, for the daily limit.
-- ---------------------------------------------------------------------------
create table public.ai_usage (
  company_id uuid not null references public.companies (id),
  day        date not null,
  count      int not null default 0 check (count >= 0),
  primary key (company_id, day)
);

-- The foreign keys promised in #52 (notes/database.md section 4): a document or an import job of
-- the same company. No rows use these columns yet.
alter table public.journal_entries
  add foreign key (document_id, company_id) references public.documents (id, company_id);
alter table public.invoices
  add foreign key (document_id, company_id) references public.documents (id, company_id);
alter table public.bank_lines
  add foreign key (job_id, company_id) references public.jobs (id, company_id);

-- ---------------------------------------------------------------------------
-- Storage: a private bucket, only the four file types, at most 10 MB. The object name is
-- {company_id}/{document_id}, and the company in the name decides who may read and upload.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

-- The company of an object name, or null if the name isn't exactly {uuid}/{uuid}.
create function public.document_object_company(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end;
$$;
revoke all on function public.document_object_company(text) from public, anon, service_role;
grant execute on function public.document_object_company(text) to authenticated;

-- Members of the company read and upload its files. Nobody changes or deletes a stored file.
create policy "kontix: members read company documents" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents'
         and public.company_role(public.document_object_company(name)) is not null);
create policy "kontix: members upload company documents" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents'
              and public.company_role(public.document_object_company(name)) is not null);

-- ---------------------------------------------------------------------------
-- add_document: upload step 2, after the browser put the file in Storage. Reads the type and the
-- size from the stored object (never from the browser), then writes the document and its
-- read_document job in one transaction. Any member of the company may upload.
-- Errors: KX006 not a member; P0002 (no_data_found) the object isn't in Storage; 23505 the same
-- file (file_sha256) is already in the company; 23514 a type or size the table doesn't take.
-- ---------------------------------------------------------------------------
create function public.add_document(
  p_company_id  uuid,
  p_document_id uuid,
  p_file_name   text,
  p_file_sha256 text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_mime text;
  v_size bigint;
begin
  if v_user is null or public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;

  select o.metadata ->> 'mimetype', (o.metadata ->> 'size')::bigint into v_mime, v_size
  from storage.objects o
  where o.bucket_id = 'documents' and o.name = p_company_id::text || '/' || p_document_id::text;
  if not found then
    raise exception 'document object missing' using errcode = 'no_data_found';
  end if;

  insert into public.documents (id, company_id, storage_path, file_name, file_sha256, mime_type,
    size_bytes, uploaded_by)
  values (p_document_id, p_company_id, 'documents/' || p_company_id::text || '/' || p_document_id::text,
    btrim(p_file_name), lower(p_file_sha256), v_mime, v_size, v_user);

  insert into public.jobs (company_id, type, target_id, created_by)
  values (p_company_id, 'read_document', p_document_id, v_user);

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (p_company_id, v_user, 'user', 'upload', 'documents', p_document_id);

  return p_document_id;
end;
$$;
revoke all on function public.add_document(uuid, uuid, text, text) from public, anon, service_role;
grant execute on function public.add_document(uuid, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Rights and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.documents enable row level security;
alter table public.jobs enable row level security;
alter table public.ai_usage enable row level security;

revoke all on public.documents, public.jobs, public.ai_usage from anon, authenticated, service_role;

-- Members read their companies' documents, jobs and usage. They write only through add_document.
grant select on public.documents, public.jobs, public.ai_usage to authenticated;
create policy "read own companies" on public.documents
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.jobs
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.ai_usage
  for select to authenticated using (public.company_role(company_id) is not null);

-- kontix_worker: claims and finishes jobs, marks a document waiting or rejected, counts its usage.
grant select on public.documents, public.jobs, public.ai_usage to kontix_worker;
grant update (status) on public.documents to kontix_worker;
grant update (status, attempts, error_code, updated_at) on public.jobs to kontix_worker;
grant insert (company_id, day, count), update (count) on public.ai_usage to kontix_worker;

create policy "worker reads documents" on public.documents
  for select to kontix_worker using (true);
create policy "worker marks documents" on public.documents
  for update to kontix_worker using (true) with check (status in ('waiting', 'rejected'));
create policy "worker runs jobs" on public.jobs
  for select to kontix_worker using (true);
create policy "worker moves jobs" on public.jobs
  for update to kontix_worker using (true) with check (true);
create policy "worker counts usage" on public.ai_usage
  for all to kontix_worker using (true) with check (true);

-- What the worker reads to build a draft (#107): the company's VAT status and limit, whether the
-- uploader runs their own business, and the posting accounts. Only these columns.
grant select (id, vat_registered, safe_limit) on public.companies to kontix_worker;
grant select (id, account_type) on public.profiles to kontix_worker;
grant select on public.posting_accounts to kontix_worker;
create policy "worker reads companies" on public.companies
  for select to kontix_worker using (true);
create policy "worker reads profiles" on public.profiles
  for select to kontix_worker using (true);
create policy "worker reads posting accounts" on public.posting_accounts
  for select to kontix_worker using (true);
