-- Kontix #122: imports. A CSV goes to the private bucket "imports", the import job (#123, the
-- parser of #138) writes what it read into import_rows, a person looks at the preview (#124), and
-- confirm_import moves the good rows into bank_lines or accounts in one transaction. Nothing here
-- posts to the journal. Also bank_statements (#73 row 6) and add_bank_line for a line typed by hand.

-- ---------------------------------------------------------------------------
-- import_batches and import_rows
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  kind            text not null check (kind in ('bank_statement', 'chart_of_accounts')),
  bank_account_id uuid,
  file_name       text not null check (btrim(file_name) <> '' and length(file_name) <= 200),
  file_sha256     text check (file_sha256 ~ '^[0-9a-f]{64}$'),  -- set by the import job
  status          text not null default 'uploading'
                  check (status in ('uploading', 'reading', 'ready', 'failed', 'confirmed', 'cancelled')),
  failure_code    text check (failure_code ~ '^[a-z0-9_]{1,64}$'),  -- the parser's code for a refused file
  summary         jsonb not null default '{}'::jsonb,  -- the parser's summary (balances, dates, line count)
  created_by      uuid references auth.users (id) on delete set null default auth.uid(),
  created_at      timestamptz not null default now(),
  unique (id, company_id),
  foreign key (bank_account_id, company_id) references public.bank_accounts (id, company_id),
  check ((kind = 'bank_statement') = (bank_account_id is not null))
);
create index import_batches_company_idx on public.import_batches (company_id, created_at desc);

create table public.import_rows (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  batch_id   uuid not null,
  row_no     int not null check (row_no >= 0),  -- the CSV line; 0 is the whole file
  fields     jsonb not null,
  error_code text check (error_code ~ '^[a-z0-9_]{1,64}$'),  -- null for a good row
  unique (batch_id, row_no),
  foreign key (batch_id, company_id) references public.import_batches (id, company_id)
);
create index import_rows_company_idx on public.import_rows (company_id);

-- ---------------------------------------------------------------------------
-- bank_statements: one per imported statement file. Opening balance + lines = closing balance.
-- ---------------------------------------------------------------------------
create table public.bank_statements (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  bank_account_id uuid not null,
  batch_id        uuid not null,
  opening_balance numeric(18,2) not null,
  closing_balance numeric(18,2) not null,
  from_date       date,
  to_date         date,
  file_sha256     text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  created_by      uuid,
  created_at      timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, file_sha256),  -- the same file twice is refused
  foreign key (bank_account_id, company_id) references public.bank_accounts (id, company_id),
  foreign key (batch_id, company_id) references public.import_batches (id, company_id)
);
create index bank_statements_company_idx on public.bank_statements (company_id);

alter table public.bank_lines
  add column statement_id uuid,
  add column row_no int check (row_no > 0),
  add foreign key (statement_id, company_id) references public.bank_statements (id, company_id),
  add constraint bank_lines_statement_row_key unique (statement_id, row_no);

-- ---------------------------------------------------------------------------
-- Rights. Members read; admin and accountant start and cancel an import; the import job
-- (kontix_worker) reads the batch and writes what it parsed, but never confirms.
-- ---------------------------------------------------------------------------
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;
alter table public.bank_statements enable row level security;
revoke all on public.import_batches, public.import_rows, public.bank_statements from anon, authenticated, service_role;

grant select on public.import_batches, public.import_rows, public.bank_statements to authenticated;
grant insert (company_id, kind, bank_account_id, file_name) on public.import_batches to authenticated;
grant update (status) on public.import_batches to authenticated;
create policy "read own companies" on public.import_batches
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "start as accountant" on public.import_batches
  for insert to authenticated with check (public.company_role(company_id) in ('admin', 'accountant'));
-- Cancelling is the only change a person makes by hand; confirming goes through confirm_import.
create policy "cancel as accountant" on public.import_batches
  for update to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant') and status in ('uploading', 'reading', 'ready', 'failed'))
  with check (status = 'cancelled');
create policy "read own companies" on public.import_rows
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.bank_statements
  for select to authenticated using (public.company_role(company_id) is not null);

grant select on public.import_batches to kontix_worker;
grant update (status, failure_code, summary, file_sha256) on public.import_batches to kontix_worker;
grant select, insert on public.import_rows to kontix_worker;
create policy "worker reads batches" on public.import_batches
  for select to kontix_worker using (true);
create policy "worker fills batches" on public.import_batches
  for update to kontix_worker
  using (status in ('uploading', 'reading'))
  with check (status in ('reading', 'ready', 'failed'));
create policy "worker reads rows" on public.import_rows
  for select to kontix_worker using (true);
create policy "worker writes rows" on public.import_rows
  for insert to kontix_worker
  with check (exists (select 1 from public.import_batches b
                      where b.id = batch_id and b.company_id = import_rows.company_id and b.status = 'reading'));

-- ---------------------------------------------------------------------------
-- Storage: the private bucket "imports", CSV only, at most 10 MB, object {company_id}/{batch_id}.
-- Members of the company read and upload; nobody changes or deletes a stored file.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imports', 'imports', false, 10485760, array['text/csv', 'application/vnd.ms-excel', 'text/plain']);

create policy "kontix: members read company imports" on storage.objects
  for select to authenticated
  using (bucket_id = 'imports' and public.company_role(public.document_object_company(name)) is not null);
create policy "kontix: members upload company imports" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'imports' and public.company_role(public.document_object_company(name)) in ('admin', 'accountant'));

-- ---------------------------------------------------------------------------
-- confirm_import: the good rows of a read batch go into their table, in one transaction.
-- KX006 not admin or accountant, or no such batch; KX010 confirmed before, or the same statement
-- file already imported; KX015 the batch isn't ready, has a bad row, or its lines don't add up.
-- Returns how many rows were added. A bank line already imported (the same line_hash on the same
-- bank account) and an account code that already exists are skipped, never changed.
-- ---------------------------------------------------------------------------
create function public.confirm_import(p_batch_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch     record;
  v_user      uuid := auth.uid();
  v_opening   numeric;
  v_closing   numeric;
  v_statement uuid;
  v_added     int := 0;
begin
  select b.* into v_batch from public.import_batches b where b.id = p_batch_id for update;
  if v_batch.id is null or coalesce(public.company_role(v_batch.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_batch.status = 'confirmed' then
    raise exception 'KX010';
  end if;
  if v_batch.status <> 'ready'
     or exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and r.error_code is not null) then
    raise exception 'KX015';
  end if;

  if v_batch.kind = 'bank_statement' then
    -- Every row must be a real line: a valid date, a non-zero amount with at most 2 decimals, a hash.
    -- The checks never cast text that isn't valid: CASE decides the order, pg_input_is_valid the date.
    if exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and (
         not pg_input_is_valid(coalesce(r.fields ->> 'booking_date', ''), 'date')
         or case when coalesce(r.fields ->> 'amount', '') ~ '^-?\d{1,16}(\.\d{1,2})?$'
                 then (r.fields ->> 'amount')::numeric = 0 else true end
         or coalesce(r.fields ->> 'line_hash', '') = ''))
       or coalesce(v_batch.summary ->> 'opening_balance', '') !~ '^-?\d{1,16}(\.\d{1,2})?$'
       or coalesce(v_batch.summary ->> 'closing_balance', '') !~ '^-?\d{1,16}(\.\d{1,2})?$'
       or not pg_input_is_valid(coalesce(v_batch.summary ->> 'from_date', '2000-01-01'), 'date')
       or not pg_input_is_valid(coalesce(v_batch.summary ->> 'to_date', '2000-01-01'), 'date')
       or v_batch.file_sha256 is null then
      raise exception 'KX015';
    end if;
    v_opening := (v_batch.summary ->> 'opening_balance')::numeric;
    v_closing := (v_batch.summary ->> 'closing_balance')::numeric;
    if v_opening + coalesce((select sum((r.fields ->> 'amount')::numeric) from public.import_rows r
                             where r.batch_id = v_batch.id), 0) <> v_closing then
      raise exception 'KX015';
    end if;
    if exists (select 1 from public.bank_statements s
               where s.company_id = v_batch.company_id and s.file_sha256 = v_batch.file_sha256) then
      raise exception 'KX010';
    end if;

    insert into public.bank_statements (company_id, bank_account_id, batch_id, opening_balance, closing_balance,
      from_date, to_date, file_sha256, created_by)
    values (v_batch.company_id, v_batch.bank_account_id, v_batch.id, v_opening, v_closing,
      (v_batch.summary ->> 'from_date')::date, (v_batch.summary ->> 'to_date')::date, v_batch.file_sha256, v_user)
    returning id into v_statement;

    insert into public.bank_lines (company_id, bank_account_id, statement_id, row_no, booking_date, amount,
      reference, counterparty, line_hash)
    select v_batch.company_id, v_batch.bank_account_id, v_statement, r.row_no, (r.fields ->> 'booking_date')::date,
      (r.fields ->> 'amount')::numeric, nullif(btrim(r.fields ->> 'reference'), ''),
      nullif(btrim(r.fields ->> 'counterparty'), ''), r.fields ->> 'line_hash'
    from public.import_rows r
    where r.batch_id = v_batch.id
    order by r.row_no
    on conflict (bank_account_id, line_hash) do nothing;
    get diagnostics v_added = row_count;
  else
    if exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and (
         coalesce(btrim(r.fields ->> 'code'), '') = '' or coalesce(btrim(r.fields ->> 'name_sq'), '') = ''
         or coalesce(r.fields ->> 'type', '') not in ('asset', 'liability', 'equity', 'revenue', 'expense'))) then
      raise exception 'KX015';
    end if;
    insert into public.accounts (company_id, code, name_sq, name_en, type)
    select v_batch.company_id, btrim(r.fields ->> 'code'), btrim(r.fields ->> 'name_sq'),
      nullif(btrim(r.fields ->> 'name_en'), ''), r.fields ->> 'type'
    from public.import_rows r
    where r.batch_id = v_batch.id
    order by r.row_no
    on conflict (company_id, code) do nothing;
    get diagnostics v_added = row_count;
  end if;

  update public.import_batches set status = 'confirmed' where id = v_batch.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_batch.company_id, v_user, 'user', 'import', 'import_batches', v_batch.id,
          jsonb_build_object('kind', v_batch.kind, 'added', v_added));
  return v_added;
end;
$$;

-- ---------------------------------------------------------------------------
-- add_bank_line: a bank line typed by hand. KX006 not admin or accountant of the account's company;
-- KX007 an amount that is 0, NaN, too large or has more than 2 decimals.
-- ---------------------------------------------------------------------------
create function public.add_bank_line(p_bank_account_id uuid, p_date date, p_amount numeric, p_text text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company uuid;
  v_user    uuid := auth.uid();
  v_id      uuid := gen_random_uuid();
begin
  select a.company_id into v_company from public.bank_accounts a where a.id = p_bank_account_id;
  if v_company is null or coalesce(public.company_role(v_company), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_amount is null or p_amount = 'NaN'::numeric or p_amount = 0 or abs(p_amount) >= 10000000000000000
     or p_amount <> round(p_amount, 2) or p_date is null then
    raise exception 'KX007';
  end if;

  insert into public.bank_lines (id, company_id, bank_account_id, booking_date, amount, reference, line_hash)
  values (v_id, v_company, p_bank_account_id, p_date, p_amount, nullif(btrim(left(p_text, 500)), ''),
          encode(sha256(convert_to('manual|' || v_id::text, 'UTF8')), 'hex'));
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_company, v_user, 'user', 'add_bank_line', 'bank_lines', v_id);
  return v_id;
end;
$$;

revoke all on function public.confirm_import(uuid) from public, anon, service_role, kontix_worker;
revoke all on function public.add_bank_line(uuid, date, numeric, text) from public, anon, service_role, kontix_worker;
grant execute on function public.confirm_import(uuid) to authenticated;
grant execute on function public.add_bank_line(uuid, date, numeric, text) to authenticated;
