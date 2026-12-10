-- Kontix #229, part 1 (first half): three of the five annual statements of Law 06/L-032 (art. 14.3) as data,
-- each with last year's figures beside this year's: the balance sheet, the income statement and the
-- statement of changes in equity. The cash flow statement and the data for the notes come next.
-- The screens are #238; close_year is part 2.
--
-- They read the precomputed account_balances (a year is twelve rows per account), plus the lines of the
-- year's opening and closing entries, which are few:
--   * an opening entry (source 'opening', "Gjendja fillestare") is part of where the year starts, so it
--     counts in the opening balance and not as a movement of the year;
--   * the closing entry (source 'closing', part 2) moves the result to retained earnings, so it is left out
--     of the income statement and of the equity movements; the result is shown once, as the result.
-- Amounts are numeric(18,2). Signs: assets and expenses positive on the debit side; liabilities, equity and
-- revenue positive on the credit side, as on the printed statements.
--
-- Rights: invoker functions, so row security applies; a reader who is not a member of the company gets
-- KX006 instead of empty statements. A year outside 2000..2100 is KX007.

-- ---------------------------------------------------------------------------
-- year_account_amounts: per account of a company, for a year, debit minus credit:
--   opening   = the balance at the end of last year, plus this year's opening entries;
--   movement  = what this year's other entries moved, without the opening and closing entries;
--   closed    = what this year's closing entry moved;
--   closing   = the balance at the end of the year (opening + movement + closed).
-- ---------------------------------------------------------------------------
create function public.year_account_amounts(p_company_id uuid, p_year int)
returns table (account_id uuid, code text, name_sq text, name_en text, type text,
               opening numeric, movement numeric, closed numeric, closing numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with sums as (
    select b.account_id,
           sum(b.debit - b.credit) filter (where p.year < p_year) as before,
           sum(b.debit - b.credit) filter (where p.year = p_year) as in_year
    from public.account_balances b
    join public.periods p on p.id = b.period_id and p.company_id = b.company_id
    where b.company_id = p_company_id and p.year <= p_year
    group by b.account_id
  ), special as (
    select l.account_id,
           sum(l.debit - l.credit) filter (where e.source = 'opening') as opened,
           sum(l.debit - l.credit) filter (where e.source = 'closing') as closed
    from public.journal_entries e
    join public.periods p on p.id = e.period_id and p.company_id = e.company_id
    join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
    where e.company_id = p_company_id and p.year = p_year and e.source in ('opening', 'closing')
    group by l.account_id
  )
  select a.id, a.code, a.name_sq, a.name_en, a.type,
         (coalesce(s.before, 0) + coalesce(x.opened, 0))::numeric(18,2),
         (coalesce(s.in_year, 0) - coalesce(x.opened, 0) - coalesce(x.closed, 0))::numeric(18,2),
         coalesce(x.closed, 0)::numeric(18,2),
         (coalesce(s.before, 0) + coalesce(s.in_year, 0))::numeric(18,2)
  from sums s
  join public.accounts a on a.id = s.account_id and a.company_id = p_company_id
  left join special x on x.account_id = s.account_id;
$$;

-- The two years side by side: this year's amounts and last year's, per account.
create function public.year_account_pairs(p_company_id uuid, p_year int)
returns table (code text, name_sq text, name_en text, type text,
               opening numeric, movement numeric, closing numeric,
               prior_opening numeric, prior_movement numeric, prior_closing numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(c.code, p.code), coalesce(c.name_sq, p.name_sq), coalesce(c.name_en, p.name_en), coalesce(c.type, p.type),
         coalesce(c.opening, 0), coalesce(c.movement, 0), coalesce(c.closing, 0),
         coalesce(p.opening, 0), coalesce(p.movement, 0), coalesce(p.closing, 0)
  from public.year_account_amounts(p_company_id, p_year) c
  full join public.year_account_amounts(p_company_id, p_year - 1) p on p.account_id = c.account_id;
$$;

-- KX006 unless the caller is a member of the company; KX007 for a year that can't be one.
create function public.year_statement_check(p_company_id uuid, p_year int)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_company_id is null or public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'KX007';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- year_balance_sheet: the accounts at the end of the year, and at the end of last year.
-- kind: asset, liability, equity, and one 'result' row: the results not yet closed into retained
-- earnings (before close_year, this year's profit, or loss below zero). Equity plus the result row is
-- the company's net worth, assets minus liabilities.
-- ---------------------------------------------------------------------------
create function public.year_balance_sheet(p_company_id uuid, p_year int)
returns table (kind text, code text, name_sq text, name_en text, amount numeric, prior_amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.year_statement_check(p_company_id, p_year);
  return query
  select r.kind, r.code, r.name_sq, r.name_en, r.amount, r.prior_amount
  from (
    select y.type as kind, y.code, y.name_sq, y.name_en,
           (case when y.type = 'asset' then y.closing else -y.closing end)::numeric(18,2) as amount,
           (case when y.type = 'asset' then y.prior_closing else -y.prior_closing end)::numeric(18,2) as prior_amount
    from public.year_account_pairs(p_company_id, p_year) y
    where y.type in ('asset', 'liability', 'equity') and (y.closing <> 0 or y.prior_closing <> 0)
    union all
    select 'result', null, null, null,
           (-coalesce(sum(y.closing), 0))::numeric(18,2), (-coalesce(sum(y.prior_closing), 0))::numeric(18,2)
    from public.year_account_pairs(p_company_id, p_year) y
    where y.type in ('revenue', 'expense')
  ) r
  order by array_position(array['asset', 'liability', 'equity', 'result'], r.kind), r.code;
end;
$$;

-- ---------------------------------------------------------------------------
-- year_income_statement: the revenue and the expenses of the year, without the closing entry, and
-- one 'result' row: revenue minus expenses (profit, or loss below zero).
-- ---------------------------------------------------------------------------
create function public.year_income_statement(p_company_id uuid, p_year int)
returns table (kind text, code text, name_sq text, name_en text, amount numeric, prior_amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.year_statement_check(p_company_id, p_year);
  return query
  select r.kind, r.code, r.name_sq, r.name_en, r.amount, r.prior_amount
  from (
    select y.type as kind, y.code, y.name_sq, y.name_en,
           (case when y.type = 'expense' then y.movement else -y.movement end)::numeric(18,2) as amount,
           (case when y.type = 'expense' then y.prior_movement else -y.prior_movement end)::numeric(18,2) as prior_amount
    from public.year_account_pairs(p_company_id, p_year) y
    where y.type in ('revenue', 'expense') and (y.movement <> 0 or y.prior_movement <> 0)
    union all
    select 'result', null, null, null,
           (-coalesce(sum(y.movement), 0))::numeric(18,2), (-coalesce(sum(y.prior_movement), 0))::numeric(18,2)
    from public.year_account_pairs(p_company_id, p_year) y
    where y.type in ('revenue', 'expense')
  ) r
  order by array_position(array['revenue', 'expense', 'result'], r.kind), r.code;
end;
$$;

-- ---------------------------------------------------------------------------
-- year_equity_changes: the statement of changes in equity, one row per line, in this order:
--   opening      net worth at the start (last year's closing, plus this year's opening entries);
--   result       the profit of the year (the income statement's result);
--   new_capital  what the owners put in: the movement of the share capital accounts (codes 30..);
--   withdrawals  what went out to the owners (withdrawals, dividends) or any other change of the other
--                equity accounts, below zero when it lowers equity;
--   closing      net worth at the end, the same as the balance sheet's equity plus its result row.
-- opening + result + new_capital + withdrawals = closing: the closing entry only moves the result inside equity.
-- ---------------------------------------------------------------------------
-- An empty company still gets its five lines, at 0.00.
create function public.year_equity_changes(p_company_id uuid, p_year int)
returns table (line text, amount numeric, prior_amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.year_statement_check(p_company_id, p_year);
  return query
  with y as (select * from public.year_account_pairs(p_company_id, p_year) where type in ('equity', 'revenue', 'expense')),
  t as (
    select coalesce(-sum(y.opening), 0) as opening, coalesce(-sum(y.prior_opening), 0) as prior_opening,
           coalesce(-sum(y.movement) filter (where y.type <> 'equity'), 0) as result,
           coalesce(-sum(y.prior_movement) filter (where y.type <> 'equity'), 0) as prior_result,
           coalesce(-sum(y.movement) filter (where y.type = 'equity' and y.code like '30%'), 0) as capital,
           coalesce(-sum(y.prior_movement) filter (where y.type = 'equity' and y.code like '30%'), 0) as prior_capital,
           coalesce(-sum(y.movement) filter (where y.type = 'equity' and y.code not like '30%'), 0) as withdrawals,
           coalesce(-sum(y.prior_movement) filter (where y.type = 'equity' and y.code not like '30%'), 0) as prior_withdrawals,
           coalesce(-sum(y.closing), 0) as closing, coalesce(-sum(y.prior_closing), 0) as prior_closing
    from y
  )
  select v.line, v.amount::numeric(18,2), v.prior::numeric(18,2)
  from t, lateral (values
    (1, 'opening', t.opening, t.prior_opening),
    (2, 'result', t.result, t.prior_result),
    (3, 'new_capital', t.capital, t.prior_capital),
    (4, 'withdrawals', t.withdrawals, t.prior_withdrawals),
    (5, 'closing', t.closing, t.prior_closing)) v (n, line, amount, prior)
  order by v.n;
end;
$$;

revoke all on function public.year_account_amounts(uuid, int), public.year_account_pairs(uuid, int),
  public.year_statement_check(uuid, int), public.year_balance_sheet(uuid, int),
  public.year_income_statement(uuid, int), public.year_equity_changes(uuid, int)
  from public, anon, service_role;
grant execute on function public.year_account_amounts(uuid, int), public.year_account_pairs(uuid, int),
  public.year_statement_check(uuid, int), public.year_balance_sheet(uuid, int),
  public.year_income_statement(uuid, int), public.year_equity_changes(uuid, int)
  to authenticated;
