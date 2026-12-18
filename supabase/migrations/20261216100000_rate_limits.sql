-- Kontix #231: limits per user per hour on the actions that cost money or time.
-- Each of them queues a job with created_by = the signed-in user: a document upload (read_document,
-- from add_document), a PDF export (export_pdf), a backup (export_backup) and an import start
-- (import_bank or import_excel, from queue_import). So one trigger on jobs covers all four.
-- Over the limit, the call fails with KX023 and nothing of it is saved.
-- Jobs inserted with no signed-in user (the worker, a migration, a seed) are not limited.

-- ---------------------------------------------------------------------------
-- The limits, in one place: how many of each action one user may start in one hour.
-- ---------------------------------------------------------------------------
create function public.rate_limit(p_action text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_action
    when 'upload'        then 100
    when 'export_pdf'    then 60
    when 'export_backup' then 5
    when 'import'        then 20
  end;
$$;

-- The action a job type counts toward; null for a job type with no limit.
create function public.rate_limit_action(p_job_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_job_type
    when 'read_document' then 'upload'
    when 'export_pdf'    then 'export_pdf'
    when 'export_backup' then 'export_backup'
    when 'import_bank'   then 'import'
    when 'import_excel'  then 'import'
  end;
$$;

-- ---------------------------------------------------------------------------
-- The trigger. It counts the user's jobs of the same action in the last hour, in every company.
-- The advisory lock makes two calls of one user wait for each other, so both can't slip under
-- the limit at the same moment. Other users don't wait.
-- ---------------------------------------------------------------------------
create function public.jobs_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_action text := public.rate_limit_action(new.type);
  v_limit  int  := public.rate_limit(v_action);
  v_used   int;
begin
  if v_user is null or v_limit is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('kontix_rate_limit:' || v_user::text || ':' || v_action, 0));

  select count(*) into v_used
  from public.jobs j
  where j.created_by = v_user
    and j.created_at > now() - interval '1 hour'
    and public.rate_limit_action(j.type) = v_action;

  if v_used >= v_limit then
    raise exception 'KX023';
  end if;
  return new;
end;
$$;

create trigger jobs_rate_limit
  before insert on public.jobs
  for each row execute function public.jobs_rate_limit();

create index jobs_created_by_idx on public.jobs (created_by, created_at);

revoke all on function public.rate_limit(text) from public, anon, service_role;
revoke all on function public.rate_limit_action(text) from public, anon, authenticated, service_role;
revoke all on function public.jobs_rate_limit() from public, anon, authenticated, service_role;
-- The app may read a limit to say it in a message.
grant execute on function public.rate_limit(text) to authenticated;
