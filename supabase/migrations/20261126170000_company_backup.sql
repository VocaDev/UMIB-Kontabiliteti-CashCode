-- Kontix #128: the full backup of a company. The company's admin asks with request_backup, which queues
-- an export_backup job. The worker (kontix_worker) reads everything through backup_data (it has no rights
-- on the tables themselves), writes a ZIP with one CSV per company table and the hash chain as canonical
-- text v2, and saves it in the private bucket "backups" at {company_id}/{job_id}. Only admins read it.

alter table public.jobs drop constraint jobs_type_check;
alter table public.jobs add constraint jobs_type_check
  check (type in ('read_document', 'export_pdf', 'export_backup'));

-- ---------------------------------------------------------------------------
-- Storage: a private bucket of ZIPs, at most 50 MB. Only the worker writes it (with its Storage key);
-- only the company's admins read it: a backup holds every table, the audit log included.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 52428800, array['application/zip']);

create policy "kontix: admins read company backups" on storage.objects
  for select to authenticated
  using (bucket_id = 'backups'
         and public.company_role(public.document_object_company(name)) = 'admin');

-- ---------------------------------------------------------------------------
-- request_backup: the company's admin only. Returns the job id (target_id is the company). A backup
-- still queued or running is returned instead of a second job. Errors: KX006 not the admin.
-- ---------------------------------------------------------------------------
create function public.request_backup(p_company_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_job  uuid;
begin
  if v_user is null or public.company_role(p_company_id) is distinct from 'admin' then
    raise exception 'KX006';
  end if;

  select j.id into v_job from public.jobs j
  where j.company_id = p_company_id and j.type = 'export_backup' and j.status in ('queued', 'running')
  order by j.created_at limit 1;
  if found then
    return v_job;
  end if;

  insert into public.jobs (company_id, type, target_id, created_by)
  values (p_company_id, 'export_backup', p_company_id, v_user)
  returning id into v_job;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (p_company_id, v_user, 'user', 'export_backup', 'jobs', v_job);
  return v_job;
end;
$$;
revoke all on function public.request_backup(uuid) from public, anon, service_role;
grant execute on function public.request_backup(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- backup_data: for kontix_worker, and only for a running export_backup job (else KX006).
-- tables: the company's row, and every row of every public table with a company_id column, so a table
--   added later is in the backup without a change here.
-- chain: per journal entry in seq order, its canonical text v2 built as verify_chain builds it, with
--   prev_hash and hash. sha256 of the text is the hash, so the file can be checked without Kontix.
-- ---------------------------------------------------------------------------
create function public.backup_data(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job    public.jobs;
  v_table  text;
  v_rows   jsonb;
  v_tables jsonb;
  v_chain  jsonb;
begin
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.type = 'export_backup' and j.status = 'running';
  if not found then
    raise exception 'KX006';
  end if;

  select jsonb_build_object('companies', coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)) into v_tables
  from public.companies c where c.id = v_job.company_id;

  for v_table in
    select c.relname
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid
    where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attname = 'company_id' and not a.attisdropped
    order by c.relname
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.company_id = $1', v_table)
      into v_rows using v_job.company_id;
    v_tables := v_tables || jsonb_build_object(v_table, v_rows);
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('seq', e.seq, 'entry_no', e.entry_no, 'prev_hash', e.prev_hash,
           'hash', e.hash,
           'text', public.ledger_canonical_text(e.company_id, e.seq, e.entry_no, e.entry_date, e.description,
             e.reversal_of, e.prev_hash, coalesce((
               select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'account_code', a.code,
                 'partner_id', l.partner_id, 'debit', l.debit::text, 'credit', l.credit::text,
                 'vat_code', vc.code, 'vat_role', l.vat_role))
               from public.journal_lines l
               join public.accounts a on a.id = l.account_id
               left join public.vat_codes vc on vc.id = l.vat_code_id
               where l.entry_id = e.id), '[]'::jsonb)))
         order by e.seq), '[]'::jsonb)
    into v_chain
  from public.journal_entries e where e.company_id = v_job.company_id;

  return jsonb_build_object('company_id', v_job.company_id, 'tables', v_tables, 'chain', v_chain);
end;
$$;
revoke all on function public.backup_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.backup_data(uuid) to kontix_worker;
