-- Kontix #229, part 2: closing the year (Law 06/L-032: the books are closed by the end of the business year).
--
-- year_close_check(company, year) says what still blocks the close, for the "Mbylle vitin" screen (#238).
-- close_year(company, year), for the admin only, refuses while anything blocks (KX008, KX010, KX017, KX024),
-- then in one transaction:
--   1. posts one closing entry (source 'closing', 31 December) through the ledger function: every revenue
--      and expense account of the year goes to zero, and the result goes to 3400 Fitimi i mbajtur;
--   2. seals December with that entry in it (seal_period: the checkpoint and the month hash);
--   3. stores the year as closed in fiscal_years, with the result and the closing balances of the balance
--      sheet accounts, which are where the next year opens;
--   4. opens the twelve months of the next year, if they don't exist yet.
--
-- Where the closing entry goes. A sealed month takes no entry (KX004, and its month hash would no longer
-- match), so the close needs January to November sealed and December open but ready to seal (its close
-- checklist), and close_year seals December itself. A December that is already sealed can't take the entry.
--
-- No opening entry is posted in the next year. The balance sheet sums account_balances over every month
-- up to the date (year_account_amounts, #308), so the closing balances already carry into January; an
-- entry repeating them would count them twice. The opening balances are stored in fiscal_years instead.

-- ---------------------------------------------------------------------------
-- fiscal_years: one row per closed year. Append-only: a closed year is never opened again here.
-- ---------------------------------------------------------------------------
create table public.fiscal_years (
  company_id       uuid not null references public.companies (id),
  year             int not null check (year between 2000 and 2100),
  closing_entry_id uuid,         -- null when every revenue and expense account was already zero
  result           numeric(18,2) not null,  -- profit positive, loss negative
  opening_balances jsonb not null check (jsonb_typeof(opening_balances) = 'array'),
  closed_by        uuid,         -- no foreign key, like audit_log
  closed_at        timestamptz not null default now(),
  primary key (company_id, year),
  foreign key (closing_entry_id, company_id) references public.journal_entries (id, company_id)
);

create trigger fiscal_years_append_only
  before update or delete on public.fiscal_years
  for each row execute function public.reject_change();
create trigger fiscal_years_no_truncate
  before truncate on public.fiscal_years
  for each statement execute function public.reject_change();

alter table public.fiscal_years enable row level security;
revoke all on public.fiscal_years from public, anon, authenticated, service_role;
grant select on public.fiscal_years to authenticated;
create policy "read own companies" on public.fiscal_years
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.fiscal_years to ledger_owner;
create policy "ledger functions" on public.fiscal_years for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- year_open_periods: the twelve open months of a year, the ones that don't exist yet. Internal: only
-- close_year calls it (ledger_owner may not insert periods itself).
-- ---------------------------------------------------------------------------
create function public.year_open_periods(p_company_id uuid, p_year int)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.periods (company_id, year, month)
  select p_company_id, p_year, m from generate_series(1, 12) m
  on conflict (company_id, year, month) do nothing;
$$;

-- ---------------------------------------------------------------------------
-- year_close_check: what blocks the close of the year, as a list. Each blocker has a kind and, where it
-- belongs to a month, the month:
--   closed              the year is closed already
--   year_not_ended      the year hasn't ended yet (today in Kosovo)
--   earlier_year        an earlier year with months in Kontix isn't closed
--   month_missing       a month of the year doesn't exist
--   month_open          a month from January to November isn't sealed
--   december_sealed     December is sealed already, so it can't take the closing entry
--   december_not_ready  December's close checklist isn't ready (period_checklist), the earlier months sealed
--   vat                 a VAT-registered company's month with VAT lines has no VAT return
--   depreciation        a month's depreciation is due and not posted
--   payroll             a month had employees and no posted payroll
--   no_retained_earnings  the company has no active posting account 3400
-- Every member may read it. KX006 for anyone else, KX007 for a year outside 2000..2100.
-- ---------------------------------------------------------------------------
create function public.year_close_check(p_company_id uuid, p_year int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today    date := (now() at time zone 'Europe/Belgrade')::date;
  v_vat      boolean;
  v_december public.periods;
  v_blockers jsonb;
begin
  if p_company_id is null or public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'KX007';
  end if;
  v_vat := coalesce((select c.vat_registered from public.companies c where c.id = p_company_id), false);
  select * into v_december from public.periods p where p.company_id = p_company_id and p.year = p_year and p.month = 12;

  with months as (
    select m, p.id, p.status,
           make_date(p_year, m, 1) as first_day,
           (make_date(p_year, m, 1) + interval '1 month - 1 day')::date as last_day
    from generate_series(1, 12) m
    left join public.periods p on p.company_id = p_company_id and p.year = p_year and p.month = m
  ), blockers as (
    select 1 as ord, 0 as m, jsonb_build_object('kind', 'closed') as b
    where exists (select 1 from public.fiscal_years f where f.company_id = p_company_id and f.year = p_year)
    union all
    select 2, 0, jsonb_build_object('kind', 'year_not_ended') where v_today < make_date(p_year + 1, 1, 1)
    union all
    select 3, y, jsonb_build_object('kind', 'earlier_year', 'year', y)
    from (select distinct p.year as y from public.periods p
          where p.company_id = p_company_id and p.year < p_year
            and not exists (select 1 from public.fiscal_years f where f.company_id = p_company_id and f.year = p.year)) e
    union all
    select 4, m, jsonb_build_object('kind', 'month_missing', 'month', m) from months where id is null
    union all
    select 5, m, jsonb_build_object('kind', 'month_open', 'month', m) from months where m < 12 and status = 'open'
    union all
    -- A closed year's December is sealed by the close itself; 'closed' says it all.
    select 6, 12, jsonb_build_object('kind', 'december_sealed', 'month', 12)
    where v_december.status = 'sealed'
      and not exists (select 1 from public.fiscal_years f where f.company_id = p_company_id and f.year = p_year)
    union all
    -- December's own checklist, once the earlier months are sealed (else month_open already says it).
    select 7, 12, jsonb_build_object('kind', 'december_not_ready', 'month', 12)
    from (select public.period_checklist(v_december.id) as c where v_december.status = 'open') x
    where (x.c ->> 'earlier_open')::int = 0 and not (x.c ->> 'ready')::boolean
    union all
    -- A VAT-registered company files the months that have VAT lines (the rule of period_checklist, #213)
    select 8, mo.m, jsonb_build_object('kind', 'vat', 'month', mo.m) from months mo
    where v_vat and mo.id is not null
      and exists (select 1 from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
                  where e.company_id = p_company_id and e.period_id = mo.id and l.vat_code_id is not null)
      and not exists (select 1 from public.vat_returns r where r.company_id = p_company_id and r.period_id = mo.id)
    union all
    select 9, mo.m, jsonb_build_object('kind', 'depreciation', 'month', mo.m) from months mo
    where mo.id is not null
      and not exists (select 1 from public.depreciation_runs r where r.company_id = p_company_id and r.period_id = mo.id)
      and exists (select 1 from public.fixed_assets f
                  cross join lateral public.depreciation_schedule(f.cost, f.useful_life_years, f.purchase_date, p_year, mo.m) s
                  where f.company_id = p_company_id and s.this_month > 0)
    union all
    select 10, mo.m, jsonb_build_object('kind', 'payroll', 'month', mo.m) from months mo
    where mo.id is not null
      and not exists (select 1 from public.payroll_runs r where r.company_id = p_company_id and r.period_id = mo.id)
      and exists (select 1 from public.employees e
                  where e.company_id = p_company_id and e.start_date <= mo.last_day
                    and (e.end_date is null or e.end_date >= mo.first_day))
    union all
    select 11, 0, jsonb_build_object('kind', 'no_retained_earnings')
    where not exists (select 1 from public.accounts a where a.company_id = p_company_id and a.code = '3400'
                        and a.type = 'equity' and a.is_active and a.is_postable)
  )
  select coalesce(jsonb_agg(b order by ord, m), '[]'::jsonb) into v_blockers from blockers;

  return jsonb_build_object('company_id', p_company_id, 'year', p_year,
    'ready', jsonb_array_length(v_blockers) = 0, 'blockers', v_blockers);
end;
$$;

-- ---------------------------------------------------------------------------
-- close_year: the admin closes the year (steps at the top of this file). Returns the fiscal_years row.
-- Errors: KX006 not the company's admin; KX007 a bad year; KX010 closed already; KX017 the year hasn't
-- ended; KX008 an earlier year or a month before December isn't closed; KX004 December is sealed already;
-- KX024 anything else on the list of year_close_check (VAT, depreciation, payroll, December's checklist,
-- a missing month or account 3400).
-- ---------------------------------------------------------------------------
create function public.close_year(p_company_id uuid, p_year int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid := public.current_user_id();
  v_check    jsonb;
  v_kinds    text[];
  v_december public.periods;
  v_retained uuid;
  v_lines    jsonb;
  v_result   numeric;
  v_entry    uuid;
  v_opening  jsonb;
begin
  if p_company_id is null or coalesce(public.company_role(p_company_id), '') <> 'admin' then
    raise exception 'KX006';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'KX007';
  end if;

  -- The chain head first, then December, in the order posting and seal_period take them, so nothing of the
  -- company is posted or sealed while the year closes. A second close waits here, then finds the first.
  insert into public.chain_heads (company_id) values (p_company_id) on conflict (company_id) do nothing;
  perform 1 from public.chain_heads h where h.company_id = p_company_id for update;
  select * into v_december from public.periods p
  where p.company_id = p_company_id and p.year = p_year and p.month = 12 for no key update;

  v_check := public.year_close_check(p_company_id, p_year);
  select array_agg(b ->> 'kind') into v_kinds from jsonb_array_elements(v_check -> 'blockers') b;
  if 'closed' = any(v_kinds) then raise exception 'KX010'; end if;
  if 'year_not_ended' = any(v_kinds) then raise exception 'KX017'; end if;
  if 'earlier_year' = any(v_kinds) or 'month_open' = any(v_kinds) then raise exception 'KX008'; end if;
  if 'december_sealed' = any(v_kinds) then raise exception 'KX004'; end if;
  if v_kinds is not null then raise exception 'KX024'; end if;

  select a.id into v_retained from public.accounts a
  where a.company_id = p_company_id and a.code = '3400' and a.type = 'equity' and a.is_active and a.is_postable;

  -- 1. The closing entry: each revenue and expense account of the year back to zero, the rest to 3400.
  with nets as (
    select b.account_id, sum(b.debit - b.credit) as net
    from public.account_balances b
    join public.periods p on p.id = b.period_id and p.company_id = b.company_id
    join public.accounts a on a.id = b.account_id and a.company_id = b.company_id
    where b.company_id = p_company_id and p.year = p_year and a.type in ('revenue', 'expense')
    group by b.account_id
    having sum(b.debit - b.credit) <> 0
  )
  select jsonb_agg(jsonb_build_object('account_id', n.account_id,
           'debit', case when n.net < 0 then (-n.net)::numeric(18,2)::text else '0' end,
           'credit', case when n.net > 0 then n.net::numeric(18,2)::text else '0' end)
         order by a.code),
         -sum(n.net)
    into v_lines, v_result
  from nets n join public.accounts a on a.id = n.account_id;
  v_result := coalesce(v_result, 0);

  if v_lines is not null then
    if v_result <> 0 then
      v_lines := v_lines || jsonb_build_object('account_id', v_retained,
        'debit', case when v_result < 0 then (-v_result)::numeric(18,2)::text else '0' end,
        'credit', case when v_result > 0 then v_result::numeric(18,2)::text else '0' end);
    end if;
    -- The source id is the same for a company and a year, so the ledger's unique index stops a second close.
    v_entry := public.ledger_post_entry(p_company_id, make_date(p_year, 12, 31), 'Mbyllja e vitit ' || p_year,
      v_lines, 'closing', md5('close_year:' || p_company_id || ':' || p_year)::uuid);
  end if;

  -- 2. December is sealed with the closing entry in it.
  perform public.seal_period(v_december.id, 'Mbyllja e vitit ' || p_year);

  -- 3. Where the next year opens: the balance sheet accounts at the end of the year.
  select coalesce(jsonb_agg(jsonb_build_object('account_id', x.account_id, 'code', x.code,
           'debit', case when x.bal > 0 then x.bal::numeric(18,2)::text else '0.00' end,
           'credit', case when x.bal < 0 then (-x.bal)::numeric(18,2)::text else '0.00' end) order by x.code), '[]')
    into v_opening
  from (select a.id as account_id, a.code, sum(b.debit - b.credit) as bal
        from public.account_balances b
        join public.periods p on p.id = b.period_id and p.company_id = b.company_id
        join public.accounts a on a.id = b.account_id and a.company_id = b.company_id
        where b.company_id = p_company_id and p.year <= p_year and a.type in ('asset', 'liability', 'equity')
        group by a.id, a.code
        having sum(b.debit - b.credit) <> 0) x;

  insert into public.fiscal_years (company_id, year, closing_entry_id, result, opening_balances, closed_by)
  values (p_company_id, p_year, v_entry, v_result, v_opening, v_user);

  -- 4. The next year's months.
  perform public.year_open_periods(p_company_id, p_year + 1);

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_company_id, v_user, 'user', 'close_year', 'fiscal_years', v_entry,
    jsonb_build_object('year', p_year, 'result', v_result::numeric(18,2)::text, 'closing_entry_id', v_entry));

  return jsonb_build_object('company_id', p_company_id, 'year', p_year, 'closing_entry_id', v_entry,
    'result', v_result::numeric(18,2)::text, 'opening_balances', v_opening);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights. The two year functions are ledger functions: close_year calls ledger_post_entry and
-- seal_period, which only ledger_owner may call. year_open_periods writes periods, so it keeps the
-- migration owner and only ledger_owner may call it.
-- ---------------------------------------------------------------------------
alter function public.year_close_check(uuid, int) owner to ledger_owner;
alter function public.close_year(uuid, int) owner to ledger_owner;
revoke all on function public.year_open_periods(uuid, int) from public, anon, authenticated, service_role;
grant execute on function public.year_open_periods(uuid, int) to ledger_owner;
revoke all on function public.year_close_check(uuid, int), public.close_year(uuid, int) from public, anon, service_role;
grant execute on function public.year_close_check(uuid, int), public.close_year(uuid, int) to authenticated;
