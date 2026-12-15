-- Kontix #298: the accountant sends a sealed month's report to the client's CEO.
-- client_month_reports keeps one row per sent month: the company, the month, a note, who sent it and when,
-- and the reports PDF job queued with it. It is append-only, like the journal: a report that was sent stays
-- sent, even if the month is reopened later. Members of the company read it; nobody writes it directly.
-- The button is in #236 (Periudhat), the CEO's side in #300.
--
-- send_month_report(period_id, note): admin or accountant only (KX006); the month must be sealed (KX022,
-- new: "the month isn't closed yet"); one report per month (KX010). It queues the reports PDF of the month
-- through request_export_pdf and writes an audit row.
-- list_month_reports(company_id): the company's reports, newest first, for its members.

create table public.client_month_reports (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  period_id  uuid not null,
  note       text check (note is null or (btrim(note) <> '' and char_length(note) <= 2000)),
  sent_by    uuid not null,  -- no foreign key, like audit_log: the report outlives a deleted user
  sent_at    timestamptz not null default now(),
  pdf_job_id uuid not null references public.jobs (id),
  unique (period_id),
  foreign key (period_id, company_id) references public.periods (id, company_id)
);
create index client_month_reports_company_idx on public.client_month_reports (company_id, sent_at desc);

create trigger client_month_reports_append_only before update or delete on public.client_month_reports
  for each row execute function public.reject_change();
create trigger client_month_reports_no_truncate before truncate on public.client_month_reports
  for each statement execute function public.reject_change();

alter table public.client_month_reports enable row level security;
revoke all on public.client_month_reports from anon, authenticated, service_role;
grant select on public.client_month_reports to authenticated;
create policy "read own companies" on public.client_month_reports
  for select to authenticated using (public.company_role(company_id) is not null);

-- ---------------------------------------------------------------------------
-- send_month_report: returns the report's id. The note is trimmed; an empty one is no note. A note above
-- 2000 characters is KX007.
-- ---------------------------------------------------------------------------
create function public.send_month_report(p_period_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_note   text := nullif(btrim(p_note), '');
  v_period public.periods;
  v_job    uuid;
  v_id     uuid;
begin
  -- The lock makes two sends of one month take turns, so the second one sees the first.
  select * into v_period from public.periods p where p.id = p_period_id for update;
  if v_user is null or not found
     or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_period.status <> 'sealed' then
    raise exception 'KX022';
  end if;
  if exists (select 1 from public.client_month_reports r where r.period_id = p_period_id) then
    raise exception 'KX010';
  end if;
  if char_length(v_note) > 2000 then
    raise exception 'KX007';
  end if;

  v_job := public.request_export_pdf(v_period.company_id, 'reports', p_period_id);

  insert into public.client_month_reports (company_id, period_id, note, sent_by, pdf_job_id)
  values (v_period.company_id, p_period_id, v_note, v_user, v_job)
  returning id into v_id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_period.company_id, v_user, 'user', 'send_month_report', 'client_month_reports', v_id,
          jsonb_build_object('period_id', p_period_id, 'year', v_period.year, 'month', v_period.month,
                             'pdf_job_id', v_job));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- list_month_reports: the company's reports, newest first. Nothing for someone who isn't a member.
-- It reads the sender's name even when the sender has left the company, so it runs as its owner and checks
-- the membership itself.
-- ---------------------------------------------------------------------------
create function public.list_month_reports(p_company_id uuid)
returns table (id uuid, period_id uuid, year int, month int, note text, sent_by_name text,
               sent_at timestamptz, pdf_job_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.period_id, p.year, p.month, r.note, nullif(btrim(pr.full_name), ''), r.sent_at, r.pdf_job_id
  from public.client_month_reports r
  join public.periods p on p.id = r.period_id and p.company_id = r.company_id
  left join public.profiles pr on pr.id = r.sent_by
  where r.company_id = p_company_id and public.company_role(p_company_id) is not null
  order by r.sent_at desc, p.year desc, p.month desc;
$$;

revoke all on function public.send_month_report(uuid, text), public.list_month_reports(uuid)
  from public, anon, service_role;
grant execute on function public.send_month_report(uuid, text), public.list_month_reports(uuid) to authenticated;
