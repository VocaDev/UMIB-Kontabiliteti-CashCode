-- Kontix #229, part 2: closing the year (Law 06/L-032: the books are closed by the end of the business year).
--
-- year_close_check(company, year) says what still blocks the close, for the "Mbylle vitin" screen (#238).
-- close_year(company, year), for the admin only, refuses while anything blocks (KX008, KX010, KX017, KX024),
-- then in one transaction:
--   1. posts one closing entry (source 'closing', 31 December) through the ledger function: every revenue
--      and expense account of the year goes to zero, and the result goes to 3400 Fitimi i mbajtur;
--   2. seals December with that entry in it (seal_month: the checkpoint and the month hash);
--   3. stores the year as closed in fiscal_years, with the result and the closing balances of the balance
--      sheet accounts, which are where the next year opens;
--   4. opens the twelve months of the next year, if they don't exist yet.
--
-- The seal of a month changes too (decided on #322):
--   * period_checklist gets two items: the month's payroll (months with an employee) and its depreciation
--     (months with an asset) are posted. So a gap can't reach a sealed month. A run whose entry was reversed
--     counts as not posted, as in fixed_assets.sql.
--   * seal_period refuses December (KX026): only close_year seals it, with the closing entry in it. The seal
--     itself is now seal_month, which only the ledger functions may call.
--   * reverse_entry refuses the closing entry (KX030), and so does correct_entry, which goes through it.
--     Reversed in January, it would move the year's result into the next year and leave the closed year
--     with no way back: 3400 empty again, and close_year answering KX010.
--
-- Where the closing entry goes. A sealed month takes no entry (KX004, and its month hash would no longer
-- match), so the close needs January to November sealed and December open but ready to seal (its close
-- checklist), and close_year seals December itself. A December sealed before this migration can't take the
-- entry: the admin reopens it first (reopen_period, #352).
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
-- month_payroll and month_depreciation: 'posted', 'missing' (due and not posted) or 'none' (nothing due).
-- A run whose entry was reversed doesn't count. Internal: the callers check who asks.
-- ---------------------------------------------------------------------------
create function public.month_payroll(p_period_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.payroll_runs r where r.period_id = p.id
                   and not exists (select 1 from public.journal_entries x where x.reversal_of = r.entry_id)) then 'posted'
    when exists (select 1 from public.employees e where e.company_id = p.company_id
                   and e.start_date < make_date(p.year, p.month, 1) + interval '1 month'
                   and (e.end_date is null or e.end_date >= make_date(p.year, p.month, 1))) then 'missing'
    else 'none' end
  from public.periods p where p.id = p_period_id;
$$;

create function public.month_depreciation(p_period_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.depreciation_runs r where r.period_id = p.id
                   and not exists (select 1 from public.journal_entries x where x.reversal_of = r.entry_id)) then 'posted'
    when exists (select 1 from public.fixed_assets f
                 cross join lateral public.depreciation_schedule(f.cost, f.useful_life_years, f.purchase_date, p.year, p.month) s
                 where f.company_id = p.company_id and s.this_month > 0) then 'missing'
    else 'none' end
  from public.periods p where p.id = p_period_id;
$$;

-- ---------------------------------------------------------------------------
-- period_checklist: as in 20261204100000_seal_vat_bank.sql, plus payroll and depreciation
-- (payroll_required, payroll_posted, depreciation_required, depreciation_posted).
-- ---------------------------------------------------------------------------
create or replace function public.period_checklist(p_period_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period         record;
  v_from           date;
  v_to             date;
  v_month_end      date;
  v_earlier_open   int;
  v_open_drafts    int;
  v_draft_invoices int;
  v_bal_debit      numeric;
  v_bal_credit     numeric;
  v_line_debit     numeric;
  v_line_credit    numeric;
  v_balanced       boolean;
  v_chain_ok       boolean;
  v_vat_required   boolean;
  v_vat_filed      boolean;
  v_bank_issues    jsonb;
  v_payroll        text;
  v_depreciation   text;
begin
  select p.* into v_period from public.periods p where p.id = p_period_id;
  -- An unknown month and a month of another company look the same to the caller
  if v_period.id is null or public.company_role(v_period.company_id) is null then
    raise exception 'KX006';
  end if;
  v_from := make_date(v_period.year, v_period.month, 1);
  v_to := (v_from + interval '1 month')::date;
  v_month_end := v_to - 1;

  -- Months close in order
  select count(*) into v_earlier_open from public.periods p
  where p.company_id = v_period.company_id and p.status = 'open'
    and (p.year, p.month) < (v_period.year, v_period.month);

  -- Nothing waits to be posted in the month: no entry draft, no draft invoice
  select count(*) into v_open_drafts from public.entry_drafts d
  where d.company_id = v_period.company_id and d.status = 'draft'
    and d.entry_date >= v_from and d.entry_date < v_to;
  select count(*) into v_draft_invoices from public.invoices i
  where i.company_id = v_period.company_id and i.status = 'draft'
    and i.issue_date >= v_from and i.issue_date < v_to;

  -- The trial balance of the month: debit = credit, and the stored balances equal the journal lines
  select coalesce(sum(b.debit), 0), coalesce(sum(b.credit), 0) into v_bal_debit, v_bal_credit
  from public.account_balances b
  where b.company_id = v_period.company_id and b.period_id = v_period.id;
  select coalesce(sum(l.debit), 0), coalesce(sum(l.credit), 0) into v_line_debit, v_line_credit
  from public.journal_entries e
  join public.journal_lines l on l.entry_id = e.id
  where e.company_id = v_period.company_id and e.period_id = v_period.id;
  v_balanced := v_bal_debit = v_bal_credit and v_bal_debit = v_line_debit and v_bal_credit = v_line_credit;

  -- The hash chain is whole
  v_chain_ok := public.verify_chain(v_period.company_id) is null;

  -- The VAT return, when the month has VAT lines and the company is VAT-registered
  v_vat_required := coalesce((select c.vat_registered from public.companies c where c.id = v_period.company_id), false)
    and exists (select 1 from public.journal_entries e
                join public.journal_lines l on l.entry_id = e.id
                where e.company_id = v_period.company_id and e.period_id = v_period.id and l.vat_code_id is not null);
  v_vat_filed := exists (select 1 from public.vat_returns r
                         where r.company_id = v_period.company_id and r.period_id = v_period.id);

  -- The bank equation as at the month's end, per bank account with a statement up to then
  select coalesce(jsonb_agg(jsonb_build_object(
           'bank_account_id', x.id, 'bank_name', x.bank_name, 'statement_balance', x.statement_balance::numeric(18,2)::text,
           'books_balance', x.books::numeric(18,2)::text, 'unreconciled', x.unreconciled::numeric(18,2)::text,
           'difference', (x.statement_balance - x.books - x.unreconciled)::numeric(18,2)::text) order by x.bank_name, x.id), '[]'::jsonb)
  into v_bank_issues
  from (
    -- The bank on the month's last day: the opening balance of the latest statement that started by then,
    -- plus that statement's own lines dated up to the month's end. A statement that runs past the month's
    -- end (16 Oct - 15 Nov) counts only its October lines; one that ends in the month gives its closing balance.
    select a.id, a.bank_name,
           s.opening_balance + coalesce((select sum(sl.amount) from public.bank_lines sl
                                         where sl.statement_id = s.id and sl.booking_date <= v_month_end), 0) as statement_balance,
           coalesce((select sum(b.debit - b.credit) from public.account_balances b
                     join public.periods p on p.id = b.period_id
                     where b.company_id = a.company_id and b.account_id = a.account_id
                       and (p.year, p.month) <= (v_period.year, v_period.month)), 0) as books,
           coalesce((select sum(l.amount) from public.bank_lines l
                     where l.bank_account_id = a.id and l.booking_date <= v_month_end
                       and l.status <> 'reconciled'), 0) as unreconciled
    from public.bank_accounts a
    join lateral (select st.id, st.opening_balance from public.bank_statements st
                  where st.bank_account_id = a.id and coalesce(st.from_date, st.to_date) <= v_month_end
                  order by coalesce(st.from_date, st.to_date) desc, st.created_at desc limit 1) s on true
    where a.company_id = v_period.company_id
  ) x
  where x.statement_balance - x.books - x.unreconciled <> 0;

  -- The month's own entries: payroll when somebody worked, depreciation when an asset wears out
  v_payroll := public.month_payroll(v_period.id);
  v_depreciation := public.month_depreciation(v_period.id);

  return jsonb_build_object(
    'period_id', v_period.id,
    'year', v_period.year,
    'month', v_period.month,
    'status', v_period.status,
    'earlier_open', v_earlier_open,
    'open_drafts', v_open_drafts,
    'draft_invoices', v_draft_invoices,
    'debit', v_bal_debit::numeric(18,2)::text,
    'credit', v_bal_credit::numeric(18,2)::text,
    'trial_balance_ok', v_balanced,
    'chain_ok', v_chain_ok,
    'vat_required', v_vat_required,
    'vat_filed', v_vat_filed,
    'bank_ok', jsonb_array_length(v_bank_issues) = 0,
    'bank_issues', v_bank_issues,
    'payroll_required', v_payroll <> 'none',
    'payroll_posted', v_payroll = 'posted',
    'depreciation_required', v_depreciation <> 'none',
    'depreciation_posted', v_depreciation = 'posted',
    'ready', v_period.status = 'open' and v_earlier_open = 0 and v_open_drafts = 0
             and v_draft_invoices = 0 and v_balanced and v_chain_ok
             and (not v_vat_required or v_vat_filed) and jsonb_array_length(v_bank_issues) = 0
             and v_payroll <> 'missing' and v_depreciation <> 'missing');
end;
$$;

-- ---------------------------------------------------------------------------
-- seal_period keeps its name, rights and errors, and refuses December: KX026. The seal of
-- 20261129100000_month_seal.sql becomes seal_month, unchanged.
-- ---------------------------------------------------------------------------
alter function public.seal_period(uuid, text) rename to seal_month;

create function public.seal_period(p_period_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only for someone who may seal it: for anyone else seal_month answers KX006, as for any month.
  if exists (select 1 from public.periods p where p.id = p_period_id and p.month = 12 and p.status = 'open'
               and coalesce(public.company_role(p.company_id), '') in ('admin', 'accountant')) then
    raise exception 'KX026';
  end if;
  return public.seal_month(p_period_id, p_reason);
end;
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
--   vat                 an open month of a VAT-registered company has VAT lines and no VAT return
--   depreciation        an open month's depreciation is due and not posted
--   payroll             an open month had employees and no posted payroll
--   no_retained_earnings  the company has no active posting account 3400
-- The last three before no_retained_earnings can also be missing in a month that is sealed already: an asset or
-- an employee registered late, or a month sealed before the checklist asked for them. A sealed month takes no
-- entry, so these don't block: they are in "warnings", with the same kind and month.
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
  v_warnings jsonb;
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
    select m, p.id, p.status
    from generate_series(1, 12) m
    left join public.periods p on p.company_id = p_company_id and p.year = p_year and p.month = m
  ), gaps as (
    -- A VAT-registered company files the months that have VAT lines (the rule of period_checklist, #213)
    select 8 as ord, mo.m, mo.status, 'vat' as kind from months mo
    where v_vat
      and exists (select 1 from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
                  where e.company_id = p_company_id and e.period_id = mo.id and l.vat_code_id is not null)
      and not exists (select 1 from public.vat_returns r where r.company_id = p_company_id and r.period_id = mo.id)
    union all
    select 9, mo.m, mo.status, 'depreciation' from months mo where public.month_depreciation(mo.id) = 'missing'
    union all
    select 10, mo.m, mo.status, 'payroll' from months mo where public.month_payroll(mo.id) = 'missing'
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
    select g.ord, g.m, jsonb_build_object('kind', g.kind, 'month', g.m) from gaps g where g.status = 'open'
    union all
    select 11, 0, jsonb_build_object('kind', 'no_retained_earnings')
    where not exists (select 1 from public.accounts a where a.company_id = p_company_id and a.code = '3400'
                        and a.type = 'equity' and a.is_active and a.is_postable)
  )
  select (select coalesce(jsonb_agg(b.b order by b.ord, b.m), '[]'::jsonb) from blockers b),
         (select coalesce(jsonb_agg(jsonb_build_object('kind', g.kind, 'month', g.m) order by g.ord, g.m), '[]'::jsonb)
          from gaps g where g.status = 'sealed')
    into v_blockers, v_warnings;

  return jsonb_build_object('company_id', p_company_id, 'year', p_year,
    'ready', jsonb_array_length(v_blockers) = 0, 'blockers', v_blockers, 'warnings', v_warnings);
end;
$$;

-- ---------------------------------------------------------------------------
-- close_year: the admin closes the year (steps at the top of this file). Returns the fiscal_years row.
-- Errors: KX006 not the company's admin; KX007 a bad year; KX010 closed already; KX017 the year hasn't
-- ended; KX008 an earlier year or a month before December isn't closed; KX004 December is sealed already
-- (the admin reopens it first);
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
  perform public.seal_month(v_december.id, 'Mbyllja e vitit ' || p_year);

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
-- reverse_entry: the same as in 20261218110000_more_limits.sql, plus the KX030 check. A year's closing
-- entry is never reversed. The owner (ledger_owner) and the rights stay.
-- ---------------------------------------------------------------------------
create or replace function public.reverse_entry(p_entry_id uuid, p_entry_date date, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry record;
  v_lines jsonb;
begin
  select e.company_id, e.entry_no, e.document_id, e.reversal_of, e.source into v_entry
  from public.journal_entries e
  where e.id = p_entry_id;
  -- An unknown entry and an entry of another company look the same to the caller
  if v_entry.company_id is null
     or coalesce(public.company_role(v_entry.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_entry.reversal_of is not null then
    raise exception 'KX029';
  end if;
  if v_entry.source = 'closing' then
    raise exception 'KX030';
  end if;

  select jsonb_agg(jsonb_build_object(
      'account_id', l.account_id, 'partner_id', l.partner_id,
      'debit', l.credit::text, 'credit', l.debit::text, 'description', l.description,
      'vat_code_id', l.vat_code_id, 'vat_role', l.vat_role) order by l.line_no)
  into v_lines
  from public.journal_lines l
  where l.entry_id = p_entry_id;

  return public.ledger_post_entry(
    v_entry.company_id, p_entry_date,
    'Stornim i ' || v_entry.entry_no || coalesce(': ' || nullif(btrim(p_reason), ''), ''),
    v_lines, 'reversal', null, p_entry_id, v_entry.document_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights. These are ledger functions: close_year calls ledger_post_entry and seal_month, which
-- only ledger_owner may call. year_open_periods writes periods, so it keeps the
-- migration owner and only ledger_owner may call it.
-- ---------------------------------------------------------------------------
alter function public.month_payroll(uuid) owner to ledger_owner;
alter function public.month_depreciation(uuid) owner to ledger_owner;
alter function public.period_checklist(uuid) owner to ledger_owner;
alter function public.seal_month(uuid, text) owner to ledger_owner;
alter function public.seal_period(uuid, text) owner to ledger_owner;
alter function public.year_close_check(uuid, int) owner to ledger_owner;
alter function public.close_year(uuid, int) owner to ledger_owner;
revoke all on function public.year_open_periods(uuid, int) from public, anon, authenticated, service_role;
grant execute on function public.year_open_periods(uuid, int) to ledger_owner;
revoke all on function public.month_payroll(uuid), public.month_depreciation(uuid), public.seal_month(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.period_checklist(uuid), public.seal_period(uuid, text) from public, anon, service_role;
grant execute on function public.period_checklist(uuid), public.seal_period(uuid, text) to authenticated;
revoke all on function public.year_close_check(uuid, int), public.close_year(uuid, int) from public, anon, service_role;
grant execute on function public.year_close_check(uuid, int), public.close_year(uuid, int) to authenticated;
