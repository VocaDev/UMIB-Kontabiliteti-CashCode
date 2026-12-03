-- Kontix #155 (Genti's list, 29 Nov) and #124: the import job. After the browser uploads a file to
-- imports/{company_id}/{batch_id}, queue_import queues a job; the worker (kontix_worker) reads the file
-- with the parsers of #123 and writes import_rows and the batch's status, as the policies of #122
-- allow. A bank statement is an import_bank job, a chart of accounts an import_excel job (#123's names).

alter table public.jobs drop constraint jobs_type_check;
alter table public.jobs add constraint jobs_type_check
  check (type in ('read_document', 'export_pdf', 'export_backup', 'import_bank', 'import_excel'));

-- ---------------------------------------------------------------------------
-- queue_import(batch_id) returns the job id. An admin or accountant of the batch's company, for a batch
-- that is still uploading and whose file is in Storage. The same batch queued again gives the same job.
-- Errors: KX006 not admin or accountant, or an unknown batch; KX010 the batch is past uploading
-- (read, failed, confirmed or cancelled); P0002 (no_data_found) the file isn't in Storage.
-- ---------------------------------------------------------------------------
create function public.queue_import(p_batch_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_batch public.import_batches;
  v_job   uuid;
begin
  select b.* into v_batch from public.import_batches b where b.id = p_batch_id for update;
  if v_user is null or v_batch.id is null
     or coalesce(public.company_role(v_batch.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;

  select j.id into v_job from public.jobs j
  where j.company_id = v_batch.company_id and j.type in ('import_bank', 'import_excel') and j.target_id = v_batch.id
  order by j.created_at limit 1;
  if found then
    return v_job;
  end if;
  if v_batch.status <> 'uploading' then
    raise exception 'KX010';
  end if;
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'imports' and o.name = v_batch.company_id::text || '/' || v_batch.id::text) then
    raise exception 'import file missing' using errcode = 'no_data_found';
  end if;

  insert into public.jobs (company_id, type, target_id, created_by)
  values (v_batch.company_id, case v_batch.kind when 'bank_statement' then 'import_bank' else 'import_excel' end,
          v_batch.id, v_user)
  returning id into v_job;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_batch.company_id, v_user, 'user', 'queue_import', 'import_batches', v_batch.id,
    jsonb_build_object('job_id', v_job, 'kind', v_batch.kind));
  return v_job;
end;
$$;
revoke all on function public.queue_import(uuid) from public, anon, service_role, kontix_worker;
grant execute on function public.queue_import(uuid) to authenticated;
