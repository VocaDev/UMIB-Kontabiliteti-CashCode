-- Kontix #389: a document the AI couldn't read, and a question to the owner, are no longer dead ends.
--
-- 1. A failed document is one with status 'rejected' whose reading job failed (a draft rejected with "Jo" has
--    a job that is done). retry_document puts it back in the queue, for any member. Sending the same file
--    again does the same instead of "uploaded already" (23505). A purchase bill typed by hand with the
--    document attached marks the document as recorded, as post_draft does for an entry.
-- 2. A question about a draft is a document request that names the draft (draft_id). The owner answers with a
--    document (fulfil_request, as before) or in words (answer_request). answer_draft answers the question the
--    AI wrote itself. The accountant reads the answer on the draft. Nothing is posted.
--
-- Errors: KX006 not a member, or a role that may not do this; KX007 an empty text or one above 500 characters;
-- KX010 the document didn't fail, the draft or the request isn't open any more, or a question already waits.
-- No new code.

-- ---------------------------------------------------------------------------
-- 1. Failed documents
-- ---------------------------------------------------------------------------
-- The failed reading job of a document, or null when the document didn't fail or a draft of it waits.
create function public.failed_document_job(p_document_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select j.id
  from public.documents d
  cross join lateral (
    select x.id, x.status from public.jobs x
    where x.company_id = d.company_id and x.type = 'read_document' and x.target_id = d.id
    order by x.created_at desc, x.id limit 1) j
  where d.id = p_document_id and d.status = 'rejected' and j.status = 'failed'
    and not exists (select 1 from public.entry_drafts e where e.document_id = d.id and e.status <> 'rejected');
$$;
revoke all on function public.failed_document_job(uuid) from public, anon, authenticated, service_role;

-- "Provo përsëri". The company's daily limit of AI reads (ai_usage) still counts each try.
create function public.retry_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_doc  public.documents;
  v_job  uuid;
begin
  select * into v_doc from public.documents d where d.id = p_document_id for update;
  if v_user is null or v_doc.id is null or public.company_role(v_doc.company_id) is null then
    raise exception 'KX006';
  end if;
  v_job := public.failed_document_job(p_document_id);
  if v_job is null then
    raise exception 'KX010';
  end if;

  update public.jobs set status = 'queued', attempts = 0, error_code = null where id = v_job;
  update public.documents set status = 'reading' where id = p_document_id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_doc.company_id, v_user, 'user', 'retry_document', 'documents', p_document_id);
end;
$$;
revoke all on function public.retry_document(uuid) from public, anon, service_role;
grant execute on function public.retry_document(uuid) to authenticated;

-- add_document, from 20261118100000_documents_jobs.sql. New: the same file as a failed document retries that
-- document and returns its id, which is then not p_document_id.
create or replace function public.add_document(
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
  v_same uuid;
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

  select d.id into v_same from public.documents d
  where d.company_id = p_company_id and d.file_sha256 = lower(p_file_sha256);
  if v_same is not null and public.failed_document_job(v_same) is not null then
    perform public.retry_document(v_same);
    return v_same;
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

-- "Ende s'e kam paguar" with a document: post_invoice puts the document on the entry; here it is recorded.
create function public.invoice_document_recorded()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.documents set status = 'done' where id = new.document_id and company_id = new.company_id;
  return null;
end;
$$;
revoke all on function public.invoice_document_recorded() from public, anon, authenticated, service_role;
create trigger journal_entries_invoice_document
  after insert on public.journal_entries
  for each row when (new.source = 'invoice' and new.document_id is not null)
  execute function public.invoice_document_recorded();

-- ---------------------------------------------------------------------------
-- 2. Questions about a draft, answered in words
-- ---------------------------------------------------------------------------
alter table public.document_requests
  add column draft_id uuid,
  add column answer   text check (btrim(answer) <> '' and char_length(answer) <= 500),
  add constraint document_requests_draft_fkey
    foreign key (draft_id, company_id) references public.entry_drafts (id, company_id),
  drop constraint document_requests_check,
  add constraint document_requests_check
    check ((status = 'fulfilled') = ((document_id is not null or answer is not null) and fulfilled_at is not null));
create index document_requests_draft_idx on public.document_requests (draft_id);
-- One waiting question per draft
create unique index document_requests_waiting_idx on public.document_requests (draft_id) where status = 'open';

-- "Pyet pronarin": the admin or the accountant asks about a waiting draft. Returns the request's id.
create function public.ask_about_draft(p_draft_id uuid, p_question text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft public.entry_drafts;
  v_text  text := btrim(p_question);
  v_id    uuid;
begin
  -- Locked, so two questions at once take turns, and a "Po" at the same time is seen here.
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id for update;
  if auth.uid() is null or v_draft.id is null
     or coalesce(public.company_role(v_draft.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if coalesce(char_length(v_text), 0) not between 1 and 500 then
    raise exception 'KX007';
  end if;
  if v_draft.status <> 'draft' or exists (
       select 1 from public.document_requests r where r.draft_id = p_draft_id and r.status = 'open') then
    raise exception 'KX010';
  end if;

  insert into public.document_requests (company_id, asked_by, kind, note, draft_id)
  values (v_draft.company_id, auth.uid(), 'other', v_text, p_draft_id)
  returning id into v_id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_draft.company_id, auth.uid(), 'user', 'request_document', 'document_requests', v_id,
    jsonb_build_object('kind', 'other', 'draft_id', p_draft_id));
  return v_id;
end;
$$;

-- The owner or the admin answers an open request in words.
create function public.answer_request(p_request_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.document_requests := public.document_request_for(p_request_id, array['owner', 'admin']);
  v_text    text := btrim(p_answer);
begin
  if coalesce(char_length(v_text), 0) not between 1 and 500 then
    raise exception 'KX007';
  end if;
  update public.document_requests
  set status = 'fulfilled', answer = v_text, fulfilled_by = auth.uid(), fulfilled_at = now()
  where id = v_request.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_request.company_id, auth.uid(), 'user', 'answer_request', 'document_requests', v_request.id);
end;
$$;

-- The owner or the admin answers the question of a waiting draft: the accountant's, when one waits, else the
-- AI's own, once. The answer to the AI is kept as a request that nobody asked (asked_by is null).
create function public.answer_draft(p_draft_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft   public.entry_drafts;
  v_text    text := btrim(p_answer);
  v_request uuid;
begin
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id for update;
  if auth.uid() is null or v_draft.id is null
     or coalesce(public.company_role(v_draft.company_id), '') not in ('owner', 'admin') then
    raise exception 'KX006';
  end if;
  if v_draft.status <> 'draft' then
    raise exception 'KX010';
  end if;

  select r.id into v_request from public.document_requests r where r.draft_id = p_draft_id and r.status = 'open';
  if v_request is not null then
    perform public.answer_request(v_request, p_answer);
    return;
  end if;

  if coalesce(char_length(v_text), 0) not between 1 and 500 then
    raise exception 'KX007';
  end if;
  if v_draft.grp is distinct from 'ask_owner' or exists (
       select 1 from public.document_requests r where r.draft_id = p_draft_id and r.status = 'fulfilled') then
    raise exception 'KX010';
  end if;
  insert into public.document_requests (company_id, kind, note, draft_id, status, answer, fulfilled_by, fulfilled_at)
  values (v_draft.company_id, 'other', left(coalesce(nullif(btrim(v_draft.question), ''), v_draft.description), 500),
    p_draft_id, 'fulfilled', v_text, auth.uid(), now())
  returning id into v_request;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_draft.company_id, auth.uid(), 'user', 'answer_request', 'document_requests', v_request);
end;
$$;

-- A draft that is posted or rejected needs no answer any more, so its question leaves the owner's list.
create function public.close_draft_questions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.document_requests set status = 'cancelled' where draft_id = new.id and status = 'open';
  return null;
end;
$$;
revoke all on function public.close_draft_questions() from public, anon, authenticated, service_role;
create trigger entry_drafts_close_questions
  after update of status on public.entry_drafts
  for each row when (old.status = 'draft' and new.status <> 'draft')
  execute function public.close_draft_questions();

revoke all on function public.ask_about_draft(uuid, text), public.answer_request(uuid, text), public.answer_draft(uuid, text)
  from public, anon, service_role;
grant execute on function public.ask_about_draft(uuid, text), public.answer_request(uuid, text), public.answer_draft(uuid, text)
  to authenticated;
