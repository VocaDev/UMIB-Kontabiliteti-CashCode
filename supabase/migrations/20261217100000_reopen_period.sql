-- Kontix #352: reopen a sealed month (product-spec.md sections 2 and 3, architecture.md section 8).
--
-- The flow, with two doors:
--   reopen_period(period_id, reason): the company's admin, with a written reason.
--     * If an invited accountant sealed the month and is still the company's accountant, the month stays
--       sealed and the call leaves a waiting request (period_reopen_requests). Returns status 'requested'.
--     * Otherwise (an admin sealed it, or that accountant has left) the month opens now. Returns 'reopened'.
--       A request that was still waiting for an accountant who left is closed as 'dropped'.
--   approve_period_reopen(request_id): only the accountant who sealed the month. It approves the request
--     and opens the month in the same transaction. An unanswered request is a no: nothing happens.
--
-- Both check the same things, under the chain-head lock that posting and seal_period take:
--   KX022 the month isn't sealed; KX008 a later month is sealed (only the last sealed month opens);
--   KX025 (new) the month is in a closed year. Also KX006 for another role or company, KX016 without a
--   reason, KX007 for a reason above 500 characters, KX010 for a request that already waits or was answered.
--
-- The earlier seal stays in the history. Who, when, why, the checkpoint hash and the month hash are on the
-- audit log's append-only 'seal' row, and the 'reopen' row repeats them under data.seal (a month sealed by
-- a seed has no 'seal' row). periods holds only the seal in force, so its columns are emptied here and
-- seal_period, unchanged, writes the new ones.
--
-- Not touched: posted entries and the hash chain (nothing is updated or deleted there), the VAT return (a
-- filed month still refuses lines with VAT, KX013) and a report already sent to the client.
--
-- A closed year: close_year (#229) posts an entry with source 'closing' dated in the year and writes an
-- audit row 'close_year' with data.year. Either one means closed. A year without revenue or expenses has
-- only the audit row. Both tables exist already, so this file doesn't wait for that one.

create table public.period_reopen_requests (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  period_id    uuid not null,
  reason       text not null check (btrim(reason) <> '' and char_length(reason) <= 500),
  requested_by uuid not null,  -- no foreign key, like audit_log: the request outlives a deleted user
  requested_at timestamptz not null default now(),
  status       text not null default 'waiting' check (status in ('waiting', 'approved', 'dropped')),
  answered_by  uuid,
  answered_at  timestamptz,
  foreign key (period_id, company_id) references public.periods (id, company_id),
  check ((status = 'waiting') = (answered_by is null and answered_at is null))
);
create index period_reopen_requests_company_idx on public.period_reopen_requests (company_id);
-- One waiting request per month
create unique index period_reopen_requests_waiting_idx on public.period_reopen_requests (period_id) where status = 'waiting';

alter table public.period_reopen_requests enable row level security;
revoke all on public.period_reopen_requests from public, anon, authenticated, service_role;
grant select on public.period_reopen_requests to authenticated;
create policy "read own companies" on public.period_reopen_requests
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert, update on public.period_reopen_requests to ledger_owner;
create policy "ledger functions" on public.period_reopen_requests
  for all to ledger_owner using (true) with check (true);

-- The functions read the role of the person who sealed the month, not only the caller's.
grant select (company_id, user_id, role) on public.company_members to ledger_owner;
create policy "ledger functions" on public.company_members for select to ledger_owner using (true);

-- ---------------------------------------------------------------------------
-- period_to_reopen: the month, locked, if it can open. Internal; the caller's role is checked before.
-- ---------------------------------------------------------------------------
create function public.period_to_reopen(p_period_id uuid, p_company_id uuid)
returns public.periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period public.periods;
begin
  -- The chain head first, then the month: the order of posting and of seal_period. A seal of the next
  -- month, or a second call for this one, waits here and then sees what this one did.
  insert into public.chain_heads (company_id) values (p_company_id) on conflict (company_id) do nothing;
  perform 1 from public.chain_heads h where h.company_id = p_company_id for update;
  select * into v_period from public.periods p
  where p.id = p_period_id and p.company_id = p_company_id for no key update;

  if v_period.status is distinct from 'sealed' then
    raise exception 'KX022';
  end if;
  if exists (select 1 from public.periods p
             where p.company_id = p_company_id and p.status = 'sealed'
               and (p.year, p.month) > (v_period.year, v_period.month)) then
    raise exception 'KX008';
  end if;
  if exists (select 1 from public.journal_entries e
             where e.company_id = p_company_id and e.source = 'closing'
               and e.entry_date between make_date(v_period.year, 1, 1) and make_date(v_period.year, 12, 31))
     or exists (select 1 from public.audit_log l
                where l.company_id = p_company_id and l.action = 'close_year'
                  and l.data ->> 'year' = v_period.year::text) then
    raise exception 'KX025';
  end if;
  return v_period;
end;
$$;

-- ---------------------------------------------------------------------------
-- open_sealed_period: opens the month and writes the audit row with the seal it had. Internal.
-- ---------------------------------------------------------------------------
create function public.open_sealed_period(p_period public.periods, p_reason text, p_request_id uuid, p_requested_by uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.periods
  set status = 'open', sealed_by = null, sealed_at = null, seal_reason = null, checkpoint_hash = null, month_hash = null
  where id = p_period.id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_period.company_id, public.current_user_id(), 'user', 'reopen', 'periods', p_period.id,
    jsonb_build_object('year', p_period.year, 'month', p_period.month, 'reason', p_reason,
      'requested_by', p_requested_by, 'request_id', p_request_id,
      'seal', jsonb_build_object('sealed_by', p_period.sealed_by, 'sealed_at', p_period.sealed_at,
        'reason', p_period.seal_reason, 'checkpoint_hash', p_period.checkpoint_hash, 'month_hash', p_period.month_hash)));

  return jsonb_build_object('period_id', p_period.id, 'year', p_period.year, 'month', p_period.month,
    'status', 'reopened', 'request_id', p_request_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- reopen_period: the admin reopens the last sealed month, or asks the accountant who sealed it.
-- ---------------------------------------------------------------------------
create function public.reopen_period(p_period_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := public.current_user_id();
  v_reason  text := btrim(p_reason);
  v_company uuid;
  v_role    text;
  v_period  public.periods;
  v_request uuid;
begin
  select p.company_id into v_company from public.periods p where p.id = p_period_id;
  v_role := public.company_role(v_company);
  -- An unknown month, another company's month and a role that may not do this look the same
  if v_company is null or v_role is null or v_role <> 'admin' then
    raise exception 'KX006';
  end if;
  if v_reason is null or v_reason = '' then
    raise exception 'KX016';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'KX007';
  end if;

  v_period := public.period_to_reopen(p_period_id, v_company);
  select r.id into v_request from public.period_reopen_requests r
  where r.period_id = p_period_id and r.status = 'waiting';

  if exists (select 1 from public.company_members m
             where m.company_id = v_company and m.user_id = v_period.sealed_by and m.role = 'accountant') then
    if v_request is not null then
      raise exception 'KX010';
    end if;
    insert into public.period_reopen_requests (company_id, period_id, reason, requested_by)
    values (v_company, p_period_id, v_reason, v_user)
    returning id into v_request;
    insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
    values (v_company, v_user, 'user', 'reopen_request', 'periods', p_period_id,
      jsonb_build_object('year', v_period.year, 'month', v_period.month, 'reason', v_reason, 'request_id', v_request));
    return jsonb_build_object('period_id', p_period_id, 'year', v_period.year, 'month', v_period.month,
      'status', 'requested', 'request_id', v_request);
  end if;

  update public.period_reopen_requests set status = 'dropped', answered_by = v_user, answered_at = now()
  where id = v_request;
  return public.open_sealed_period(v_period, v_reason, null, v_user);
end;
$$;

-- ---------------------------------------------------------------------------
-- approve_period_reopen: the accountant who sealed the month agrees, and the month opens.
-- ---------------------------------------------------------------------------
create function public.approve_period_reopen(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := public.current_user_id();
  v_request public.period_reopen_requests;
  v_role    text;
  v_period  public.periods;
begin
  select * into v_request from public.period_reopen_requests r where r.id = p_request_id;
  v_role := public.company_role(v_request.company_id);
  if v_request.id is null or v_role is null or v_role <> 'accountant' then
    raise exception 'KX006';
  end if;

  -- Read again under the lock: a second click finds the request answered, not the month open.
  perform 1 from public.chain_heads h where h.company_id = v_request.company_id for update;
  select * into v_request from public.period_reopen_requests r where r.id = p_request_id;
  if v_request.status <> 'waiting' then
    raise exception 'KX010';
  end if;
  v_period := public.period_to_reopen(v_request.period_id, v_request.company_id);
  if v_period.sealed_by is distinct from v_user then
    raise exception 'KX006';
  end if;

  update public.period_reopen_requests set status = 'approved', answered_by = v_user, answered_at = now()
  where id = v_request.id;
  return public.open_sealed_period(v_period, v_request.reason, v_request.id, v_request.requested_by);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights: ledger functions, like seal_period. The two helpers trust their caller, so only
-- ledger_owner may call them.
-- ---------------------------------------------------------------------------
alter function public.period_to_reopen(uuid, uuid) owner to ledger_owner;
alter function public.open_sealed_period(public.periods, text, uuid, uuid) owner to ledger_owner;
alter function public.reopen_period(uuid, text) owner to ledger_owner;
alter function public.approve_period_reopen(uuid) owner to ledger_owner;

revoke all on function public.period_to_reopen(uuid, uuid), public.open_sealed_period(public.periods, text, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.reopen_period(uuid, text), public.approve_period_reopen(uuid)
  from public, anon, service_role;
grant execute on function public.reopen_period(uuid, text), public.approve_period_reopen(uuid) to authenticated;
