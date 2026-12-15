-- Kontix #228: the accountant's queue across clients, and the documents a client still owes.
-- firm_workload() counts, for every company where the user is accountant or admin, what is waiting:
-- drafts to approve, bank lines not reconciled, documents not posted, open document requests, earlier
-- months still open, and the next VAT date with the days left. document_requests is what the accountant
-- asks a client for ("the November bank statement"); the owner or the admin fulfils it with an upload.
-- Members read the requests; only these functions write them, each with an audit row.

-- ---------------------------------------------------------------------------
-- document_requests
-- ---------------------------------------------------------------------------
create table public.document_requests (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id),
  asked_by         uuid,  -- no foreign key, like audit_log: the request outlives a deleted user
  kind             text not null check (kind in ('invoice', 'receipt', 'bank_statement', 'other')),
  note             text check (note is null or (btrim(note) <> '' and length(note) <= 500)),
  month            date check (month is null or month = date_trunc('month', month)::date),  -- the month it is for, its 1st day
  due_date         date,
  status           text not null default 'open' check (status in ('open', 'fulfilled', 'cancelled')),
  document_id      uuid,
  fulfilled_by     uuid,
  fulfilled_at     timestamptz,
  last_reminded_at timestamptz,
  created_at       timestamptz not null default now(),
  unique (id, company_id),
  foreign key (document_id, company_id) references public.documents (id, company_id),
  check ((status = 'fulfilled') = (document_id is not null and fulfilled_at is not null))
);

create index document_requests_company_status_idx on public.document_requests (company_id, status);

alter table public.document_requests enable row level security;
revoke all on public.document_requests from anon, authenticated, service_role;
grant select on public.document_requests to authenticated;

-- Every member reads its companies' requests: the accountant who asks, the owner who has to upload.
create policy "members read requests" on public.document_requests
  for select to authenticated using (public.company_role(company_id) is not null);

-- ---------------------------------------------------------------------------
-- request_document: the accountant or the admin asks a client for a document. Returns the request id.
-- Errors: KX006 not the company's accountant or admin; 22023 an unknown kind or a bad note.
-- ---------------------------------------------------------------------------
create function public.request_document(p_company_id uuid, p_kind text, p_note text default null,
                                        p_month date default null, p_due_date date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_id   uuid;
begin
  if v_user is null or coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_kind is null or p_kind not in ('invoice', 'receipt', 'bank_statement', 'other') then
    raise exception 'unknown document kind' using errcode = 'invalid_parameter_value';
  end if;
  if length(v_note) > 500 then
    raise exception 'note too long' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.document_requests (company_id, asked_by, kind, note, month, due_date)
  values (p_company_id, v_user, p_kind, v_note, date_trunc('month', p_month)::date, p_due_date)
  returning id into v_id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_company_id, v_user, 'user', 'request_document', 'document_requests', v_id,
    jsonb_build_object('kind', p_kind, 'month', date_trunc('month', p_month)::date, 'due_date', p_due_date));
  return v_id;
end;
$$;

-- The open request of the caller's company, locked, or KX006 (unknown, another company's, or a role that
-- may not do this). KX010: it is not open any more.
create function public.document_request_for(p_request_id uuid, p_roles text[])
returns public.document_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.document_requests;
begin
  select * into v_request from public.document_requests r where r.id = p_request_id for update;
  if v_request.id is null or auth.uid() is null
     or coalesce(public.company_role(v_request.company_id), '') <> all (p_roles) then
    raise exception 'KX006';
  end if;
  if v_request.status <> 'open' then
    raise exception 'KX010';
  end if;
  return v_request;
end;
$$;

-- ---------------------------------------------------------------------------
-- fulfil_request: the owner or the admin attaches a document uploaded to the same company.
-- Errors: KX006 not the owner or admin, or the document isn't the company's; KX010 not open.
-- ---------------------------------------------------------------------------
create function public.fulfil_request(p_request_id uuid, p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.document_requests := public.document_request_for(p_request_id, array['owner', 'admin']);
begin
  if not exists (select 1 from public.documents d where d.id = p_document_id and d.company_id = v_request.company_id) then
    raise exception 'KX006';
  end if;
  update public.document_requests
  set status = 'fulfilled', document_id = p_document_id, fulfilled_by = auth.uid(), fulfilled_at = now()
  where id = v_request.id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_request.company_id, auth.uid(), 'user', 'fulfil_request', 'document_requests', v_request.id,
    jsonb_build_object('document_id', p_document_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- cancel_request: the accountant or the admin takes a request back. Errors: KX006, KX010.
-- ---------------------------------------------------------------------------
create function public.cancel_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.document_requests := public.document_request_for(p_request_id, array['admin', 'accountant']);
begin
  update public.document_requests set status = 'cancelled' where id = v_request.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_request.company_id, auth.uid(), 'user', 'cancel_request', 'document_requests', v_request.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- remind_request: the accountant or the admin reminds the client. It stores the time; Kontix has no mail
-- sender yet, so no mail is sent. Returns the time. Errors: KX006, KX010.
-- ---------------------------------------------------------------------------
create function public.remind_request(p_request_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.document_requests := public.document_request_for(p_request_id, array['admin', 'accountant']);
  v_now     timestamptz := now();
begin
  update public.document_requests set last_reminded_at = v_now where id = v_request.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_request.company_id, auth.uid(), 'user', 'remind_request', 'document_requests', v_request.id);
  return v_now;
end;
$$;

-- ---------------------------------------------------------------------------
-- firm_workload: one row per company where the user is accountant or admin (the owner's companies are not
-- clients). Today is Kosovo's date. The VAT date follows ATK's rule (notes/kosovo-rules.md): a month's return
-- is due by the 20th of the next month. The next VAT date is the deadline of the earliest ended month with
-- no filed return, or, when every ended month is filed, the current month's. Days left are negative when
-- late. A company that isn't VAT-registered has no VAT date.
-- Both month figures start at the company's first real month: the month of its first posted entry that isn't
-- an opening balance, or the month it was added if that is earlier or there is no entry. create_company opens
-- every month of the year, so the months before the company started are neither open work nor late VAT.
-- ---------------------------------------------------------------------------
create function public.firm_workload()
returns table (
  company_id uuid, company_name text, role text,
  drafts_waiting int, bank_lines_open int, documents_open int, requests_open int,
  months_open_before int, next_vat_date date, vat_days_left int
)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'Europe/Belgrade')::date as d),
  mine as (
    select m.company_id, m.role, c.name, c.vat_registered,
      least(
        date_trunc('month', c.created_at at time zone 'Europe/Belgrade')::date,
        (select date_trunc('month', min(e.entry_date))::date from public.journal_entries e
         where e.company_id = c.id and e.source <> 'opening')
      ) as start_month
    from public.company_members m
    join public.companies c on c.id = m.company_id
    where m.user_id = auth.uid() and m.role in ('admin', 'accountant')
  )
  select mine.company_id, mine.name, mine.role,
    (select count(*)::int from public.entry_drafts d where d.company_id = mine.company_id and d.status = 'draft'),
    (select count(*)::int from public.bank_lines l where l.company_id = mine.company_id and l.status <> 'reconciled'),
    (select count(*)::int from public.documents o where o.company_id = mine.company_id and o.status in ('reading', 'waiting')),
    (select count(*)::int from public.document_requests r where r.company_id = mine.company_id and r.status = 'open'),
    (select count(*)::int from public.periods p where p.company_id = mine.company_id and p.status = 'open'
       and make_date(p.year, p.month, 1) >= mine.start_month
       and make_date(p.year, p.month, 1) < date_trunc('month', today.d)::date),
    vat.due,
    vat.due - today.d
  from mine
  cross join today
  left join lateral (
    select (coalesce(
      (select min(make_date(p.year, p.month, 1)) from public.periods p
       where p.company_id = mine.company_id
         and make_date(p.year, p.month, 1) >= mine.start_month
         and make_date(p.year, p.month, 1) < date_trunc('month', today.d)::date
         and not exists (select 1 from public.vat_returns r where r.period_id = p.id)),
      date_trunc('month', today.d)::date) + interval '1 month' + interval '19 days')::date as due
    where mine.vat_registered
  ) vat on true
  order by mine.name, mine.company_id;
$$;

-- ---------------------------------------------------------------------------
-- Rights: members call these through the app; the helper is internal.
-- ---------------------------------------------------------------------------
revoke all on function public.document_request_for(uuid, text[]) from public, anon, authenticated, service_role;
revoke all on function public.request_document(uuid, text, text, date, date) from public, anon, service_role;
revoke all on function public.fulfil_request(uuid, uuid) from public, anon, service_role;
revoke all on function public.cancel_request(uuid) from public, anon, service_role;
revoke all on function public.remind_request(uuid) from public, anon, service_role;
revoke all on function public.firm_workload() from public, anon, service_role;
grant execute on function public.request_document(uuid, text, text, date, date) to authenticated;
grant execute on function public.fulfil_request(uuid, uuid) to authenticated;
grant execute on function public.cancel_request(uuid) to authenticated;
grant execute on function public.remind_request(uuid) to authenticated;
grant execute on function public.firm_workload() to authenticated;
