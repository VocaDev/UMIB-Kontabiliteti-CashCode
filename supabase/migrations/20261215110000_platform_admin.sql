-- Kontix #230: what the platform admin reads (screens D1 to D4, #243), and one thing they may do: retry a
-- failed background job. The platform admin runs the product but never reads a company's books, so these
-- functions return counts, dates, names and statuses only: no amount, no journal line, no document.
--
-- Every function checks is_platform_admin() first. Anyone else gets no rows (admin_retry_job: KX006).
-- They run as their owner, because the platform admin is not a member of the companies they list; row
-- security would show them nothing.

-- ---------------------------------------------------------------------------
-- admin_users: name, email, account type, created, last sign-in, number of companies. Newest first.
-- p_search matches the name or the email; p_limit is 1..200 (50 when not given).
-- ---------------------------------------------------------------------------
create function public.admin_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, full_name text, email text, account_type text, created_at timestamptz,
               last_sign_in_at timestamptz, companies bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, u.email::text, p.account_type, p.created_at, u.last_sign_in_at,
         (select count(*) from public.company_members m where m.user_id = p.id)
  from public.profiles p
  join auth.users u on u.id = p.id
  where public.is_platform_admin()
    and (nullif(btrim(p_search), '') is null
         or p.full_name ilike '%' || btrim(p_search) || '%' or u.email ilike '%' || btrim(p_search) || '%')
  order by p.created_at desc, p.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- admin_companies: name, NUI, members, created, the date of the last entry, and the open months that have
-- begun (a month of next year that is still ahead isn't counted). Counts and dates only.
-- ---------------------------------------------------------------------------
create function public.admin_companies(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, name text, nui text, members bigint, created_at timestamptz,
               last_entry_date date, open_months bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.nui,
         (select count(*) from public.company_members m where m.company_id = c.id),
         c.created_at,
         (select max(e.entry_date) from public.journal_entries e where e.company_id = c.id),
         (select count(*) from public.periods p
          where p.company_id = c.id and p.status = 'open' and make_date(p.year, p.month, 1) <= current_date)
  from public.companies c
  where public.is_platform_admin()
    and (nullif(btrim(p_search), '') is null
         or c.name ilike '%' || btrim(p_search) || '%' or c.nui ilike '%' || btrim(p_search) || '%')
  order by c.created_at desc, c.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- admin_jobs: the background jobs, newest first, with the company's name and the error code.
-- p_status and p_type filter when given.
-- ---------------------------------------------------------------------------
create function public.admin_jobs(p_status text default null, p_type text default null,
                                  p_limit int default 50, p_offset int default 0)
returns table (id uuid, company_id uuid, company_name text, type text, export_kind text, status text,
               error_code text, attempts int, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select j.id, j.company_id, c.name, j.type, j.export_kind, j.status, j.error_code, j.attempts,
         j.created_at, j.updated_at
  from public.jobs j
  join public.companies c on c.id = j.company_id
  where public.is_platform_admin()
    and (p_status is null or j.status = p_status)
    and (p_type is null or j.type = p_type)
  order by j.created_at desc, j.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- admin_retry_job: a failed job goes back to the queue with its attempts at 0, and what its failure
-- marked goes back to where the worker starts: a document read by the AI to "reading", an import batch
-- to "uploading". Only a failed job: one that is queued, running or done is KX010, so a second click
-- retries nothing. KX006 for anyone but the platform admin and for an unknown job. Writes an audit row on
-- the job's company, so the company's log shows that the platform admin retried its job.
-- ---------------------------------------------------------------------------
create function public.admin_retry_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_job  public.jobs;
begin
  if v_user is null or not public.is_platform_admin() then
    raise exception 'KX006';
  end if;
  select * into v_job from public.jobs j where j.id = p_job_id for update;
  if not found then
    raise exception 'KX006';
  end if;
  if v_job.status <> 'failed' then
    raise exception 'KX010';
  end if;

  update public.jobs set status = 'queued', attempts = 0, error_code = null where id = v_job.id;
  if v_job.type = 'read_document' then
    update public.documents set status = 'reading'
    where id = v_job.target_id and company_id = v_job.company_id and status = 'rejected';
  elsif v_job.type in ('import_bank', 'import_excel') then
    update public.import_batches set status = 'uploading', failure_code = null
    where id = v_job.target_id and company_id = v_job.company_id and status = 'failed';
  end if;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_job.company_id, v_user, 'user', 'retry_job', 'jobs', v_job.id,
          jsonb_build_object('type', v_job.type, 'error_code', v_job.error_code, 'attempts', v_job.attempts));
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_ai_usage: AI calls per company per day, between two dates (at most 366 days, else KX007).
-- ai_usage holds only a count today; input and output tokens are a follow-up in the worker.
-- ---------------------------------------------------------------------------
create function public.admin_ai_usage(p_from date, p_to date)
returns table (day date, company_id uuid, company_name text, calls int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    return;
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'KX007';
  end if;
  return query
  select a.day, a.company_id, c.name, a.count
  from public.ai_usage a
  join public.companies c on c.id = a.company_id
  where a.day between p_from and p_to
  order by a.day desc, c.name, a.company_id;
end;
$$;

revoke all on function public.admin_users(text, int, int), public.admin_companies(text, int, int),
  public.admin_jobs(text, text, int, int), public.admin_retry_job(uuid), public.admin_ai_usage(date, date)
  from public, anon, service_role;
grant execute on function public.admin_users(text, int, int), public.admin_companies(text, int, int),
  public.admin_jobs(text, text, int, int), public.admin_retry_job(uuid), public.admin_ai_usage(date, date)
  to authenticated;
