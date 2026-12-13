-- Kontix #229, part 1 (second half): the cash flow statement and the data for the notes, the last two of
-- the five annual statements (Law 06/L-032, art. 14.3), each with last year's figures. Builds on
-- 20261214100000_year_end_statements.sql (year_account_amounts, year_statement_check).
--
-- Cash flow, the direct way the issue asks: the year's bank and cash movements, grouped by the other
-- account of each entry. Money accounts are the asset accounts of group 26 (banks, Arka, card payments
-- on their way to the bank). The other account sets the activity:
--   investing  group 1 (fixed assets: equipment, vehicles, their depreciation);
--   financing  equity (capital in, withdrawals and dividends out) and group 46 (loans);
--   operating  everything else (customers, suppliers, salaries, taxes, VAT, revenue, expenses).
-- In an entry that touches money, each other line counts its credit minus debit, so the lines of one entry
-- add up to exactly the money it moved. A transfer between two money accounts has no other line and
-- counts nothing; an entry without money (a bill on credit) counts nothing. The opening and closing
-- entries are not flows: the opening entry's money is in the opening balance.
-- This one reads the year's journal lines, as grouping by the other account needs the lines; it runs once
-- a year per company.
--
-- Notes: the figures the notes need, per account (fixed assets, receivables, payables), and the
-- accounting policies as keys for the screens to translate (#238), never as text here.
-- Rights as for the other statements: KX006 for a non-member, KX007 for a bad year.

-- ---------------------------------------------------------------------------
-- year_cash_movements: per other account, the money it brought in (above 0) or took out (below 0).
-- ---------------------------------------------------------------------------
create function public.year_cash_movements(p_company_id uuid, p_year int)
returns table (account_id uuid, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with lines as (
    select l.entry_id, l.account_id, l.debit, l.credit, (a.type = 'asset' and a.code like '26%') as money
    from public.journal_entries e
    join public.periods p on p.id = e.period_id and p.company_id = e.company_id
    join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
    join public.accounts a on a.id = l.account_id and a.company_id = l.company_id
    where e.company_id = p_company_id and p.year = p_year and e.source not in ('opening', 'closing')
  )
  select l.account_id, sum(l.credit - l.debit)::numeric(18,2)
  from lines l
  where not l.money and l.entry_id in (select m.entry_id from lines m where m.money)
  group by l.account_id;
$$;

-- ---------------------------------------------------------------------------
-- year_cash_flow: kind opening (money at the start), operating / investing / financing (one row per
-- other account), closing (money at the end). opening + the three activities = closing.
-- ---------------------------------------------------------------------------
create function public.year_cash_flow(p_company_id uuid, p_year int)
returns table (kind text, code text, name_sq text, name_en text, amount numeric, prior_amount numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.year_statement_check(p_company_id, p_year);
  return query
  with money as (
    select coalesce(sum(c.opening) filter (where c.y = 0), 0) as opening, coalesce(sum(c.opening) filter (where c.y = 1), 0) as prior_opening,
           coalesce(sum(c.closing) filter (where c.y = 0), 0) as closing, coalesce(sum(c.closing) filter (where c.y = 1), 0) as prior_closing
    from (select 0 as y, a.* from public.year_account_amounts(p_company_id, p_year) a
          union all
          select 1, a.* from public.year_account_amounts(p_company_id, p_year - 1) a) c
    where c.type = 'asset' and c.code like '26%'
  ), moves as (
    select coalesce(c.account_id, p.account_id) as account_id, coalesce(c.amount, 0) as amount, coalesce(p.amount, 0) as prior
    from public.year_cash_movements(p_company_id, p_year) c
    full join public.year_cash_movements(p_company_id, p_year - 1) p on p.account_id = c.account_id
  ), items as (
    select 'opening' as kind, null::text as code, null::text as name_sq, null::text as name_en, m.opening as amount, m.prior_opening as prior from money m
    union all
    select case when a.code like '1%' then 'investing'
                when a.type = 'equity' or a.code like '46%' then 'financing'
                else 'operating' end,
           a.code, a.name_sq, a.name_en, v.amount, v.prior
    from moves v join public.accounts a on a.id = v.account_id and a.company_id = p_company_id
    where v.amount <> 0 or v.prior <> 0
    union all
    select 'closing', null, null, null, m.closing, m.prior_closing from money m
  )
  select r.kind, r.code, r.name_sq, r.name_en, r.amount::numeric(18,2), r.prior::numeric(18,2)
  from items r
  order by array_position(array['opening', 'operating', 'investing', 'financing', 'closing'], r.kind), r.code;
end;
$$;

-- ---------------------------------------------------------------------------
-- year_notes: section policy (key only: notes.policy.<name>, in this order), and per account
-- fixed_assets (group 1), receivables (group 24) and payables (group 40), with the balance at the start,
-- the movement of the year and the balance at the end (as on the balance sheet: assets on the debit side,
-- payables on the credit side), and last year's end.
-- ---------------------------------------------------------------------------
create function public.year_notes(p_company_id uuid, p_year int)
returns table (section text, key text, code text, name_sq text, name_en text,
               opening numeric, movement numeric, closing numeric, prior_closing numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform public.year_statement_check(p_company_id, p_year);
  return query
  select r.section, r.key, r.code, r.name_sq, r.name_en, r.opening, r.movement, r.closing, r.prior_closing
  from (
    select 'policy' as section, 'notes.policy.' || k.name as key, null::text as code, null::text as name_sq,
           null::text as name_en, null::numeric as opening, null::numeric as movement, null::numeric as closing,
           null::numeric as prior_closing, k.n
    from unnest(array['basis', 'currency', 'revenue', 'fixed_assets', 'inventory', 'receivables', 'vat'])
         with ordinality k (name, n)
    union all
    select case when y.code like '1%' then 'fixed_assets' when y.code like '24%' then 'receivables' else 'payables' end,
           null, y.code, y.name_sq, y.name_en,
           (y.sign * y.opening)::numeric(18,2), (y.sign * (y.closing - y.opening))::numeric(18,2),
           (y.sign * y.closing)::numeric(18,2), (y.sign * y.prior_closing)::numeric(18,2), 0
    from (
      select p.*, case when p.type = 'asset' then 1 else -1 end as sign
      from public.year_account_pairs(p_company_id, p_year) p
      where (p.type = 'asset' and (p.code like '1%' or p.code like '24%')) or (p.type = 'liability' and p.code like '40%')
    ) y
    where y.opening <> 0 or y.movement <> 0 or y.closing <> 0 or y.prior_closing <> 0
  ) r
  order by array_position(array['policy', 'fixed_assets', 'receivables', 'payables'], r.section), r.n, r.code;
end;
$$;

revoke all on function public.year_cash_movements(uuid, int), public.year_cash_flow(uuid, int), public.year_notes(uuid, int)
  from public, anon, service_role;
grant execute on function public.year_cash_movements(uuid, int), public.year_cash_flow(uuid, int), public.year_notes(uuid, int)
  to authenticated;
