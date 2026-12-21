-- Kontix #189: read-only accounting checks for the live database.
-- A platform admin runs this in the Supabase dashboard SQL Editor with the postgres role.
-- With psql, run as postgres: psql -X -v ON_ERROR_STOP=1 -f e2e/accounting-check.sql
-- Run on Thu 10 and Sat 12 Dec 2026 and post the results on umbrella issue #188. The Sat run must be clean.
-- PASS means the amounts agree. FAIL means a mismatch or a missing balance total. The summary counts both.
-- Journal lines supply entry/month balancing, Storno and Muaji VAT. Account balances supply the period
-- totals and cumulative accounting equation. VAT book boxes and filed returns supply the filing totals.
with companies as (
  select id, name, vat_registered from public.companies
  -- where id = '00000000-0000-0000-0000-000000000000'::uuid
), entry_totals as (
  select e.company_id, e.period_id, e.entry_no, count(l.id) as line_count,
         coalesce(sum(l.debit), 0) as debit, coalesce(sum(l.credit), 0) as credit
  from companies c join public.journal_entries e on e.company_id = c.id
  left join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
  group by e.company_id, e.period_id, e.id, e.entry_no
), journal_months as (
  select company_id, period_id, sum(debit) as debit, sum(credit) as credit
  from entry_totals group by company_id, period_id
), balance_months as (
  select b.company_id, b.period_id, sum(b.debit) as debit, sum(b.credit) as credit,
         coalesce(sum(b.debit - b.credit) filter (where a.type = 'asset'), 0) as assets,
         coalesce(sum(b.credit - b.debit) filter (where a.type in ('liability', 'equity')), 0) as claims,
         coalesce(sum(b.credit - b.debit) filter (where a.type in ('revenue', 'expense')), 0) as profit
  from companies c join public.account_balances b on b.company_id = c.id
  join public.accounts a on a.id = b.account_id and a.company_id = b.company_id
  group by b.company_id, b.period_id
), month_totals as (
  select coalesce(j.company_id, b.company_id) as company_id, coalesce(j.period_id, b.period_id) as period_id,
         j.debit as journal_debit, j.credit as journal_credit,
         b.debit as balance_debit, b.credit as balance_credit,
         sum(b.assets) over months as assets, sum(b.claims + b.profit) over months as claims_and_profit
  from journal_months j full join balance_months b using (company_id, period_id)
  join public.periods p on p.id = coalesce(j.period_id, b.period_id)
  window months as (partition by coalesce(j.company_id, b.company_id) order by p.year, p.month)
), storno as (
  select r.company_id, r.period_id, r.entry_no, a.code, sum(l.debit - l.credit) as net
  from companies c join public.journal_entries r on r.company_id = c.id and r.reversal_of is not null
  join public.journal_lines l on l.company_id = r.company_id and l.entry_id in (r.id, r.reversal_of)
  join public.accounts a on a.id = l.account_id and a.company_id = l.company_id
  group by r.company_id, r.period_id, r.id, r.entry_no, a.code
), vat_lines as (
  select e.company_id, e.period_id, v.vat_rate_code,
         case when v.kind = 'output' or (v.kind = 'reverse_charge' and po.account_id is not null)
              then l.credit - l.debit else 0 end as sales,
         case when v.kind in ('input', 'import') or (v.kind = 'reverse_charge' and pi.account_id is not null)
              then l.debit - l.credit else 0 end as purchases
  from companies c join public.journal_entries e on e.company_id = c.id
  join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
  join public.vat_codes v on v.id = l.vat_code_id
  left join public.posting_accounts po on po.company_id = e.company_id and po.purpose = 'vat_output' and po.account_id = l.account_id
  left join public.posting_accounts pi on pi.company_id = e.company_id and pi.purpose = 'vat_input' and pi.account_id = l.account_id
  where c.vat_registered and l.vat_role = 'tax' and v.code <> 'in_no_credit'
    -- A purchase with no supplier that was reversed is in no VAT book, and neither is its Storno (#387)
    and not (v.kind = 'input'
      and exists (select 1 from public.journal_entries r where r.reversal_of = coalesce(e.reversal_of, e.id))
      and not exists (select 1 from public.journal_lines s where s.entry_id = e.id and s.partner_id is not null))
), vat_checks as (
  select p.company_id, p.id as period_id, v.check_name, coalesce(v.expected, 0) as expected, coalesce(v.actual, 0) as actual
  from companies c join public.periods p on p.company_id = c.id
  left join public.vat_returns f on f.period_id = p.id and f.company_id = p.company_id
  cross join lateral (
    select sum(sales) as sales, sum(purchases) as purchases,
           sum(sales) filter (where vat_rate_code = 'standard') as sales_k1,
           sum(sales) filter (where vat_rate_code = 'reduced') as sales_k2,
           sum(purchases) filter (where vat_rate_code = 'standard') as purchase_k1,
           sum(purchases) filter (where vat_rate_code = 'reduced') as purchase_k2
    from vat_lines v where v.period_id = p.id and v.company_id = p.company_id
  ) l
  cross join lateral (
    select sum(c30) as total, sum(k1) as k1, sum(k2) as k2 from public.vat_sales_book b
    where b.company_id = p.company_id and b.year = p.year and b.month = p.month
  ) s
  cross join lateral (
    select sum(c67) as total, sum(k1) as k1, sum(k2) as k2 from public.vat_purchase_book b
    where b.company_id = p.company_id and b.year = p.year and b.month = p.month
  ) b
  cross join lateral (values
    ('Sales VAT K1', l.sales_k1, s.k1), ('Sales VAT K2', l.sales_k2, s.k2),
    ('Purchase VAT K1', l.purchase_k1, b.k1), ('Purchase VAT K2', l.purchase_k2, b.k2),
    ('Sales VAT', l.sales, s.total), ('Purchase VAT', l.purchases, b.total),
    ('VAT due', coalesce(l.sales, 0) - coalesce(l.purchases, 0), coalesce(s.total, 0) - coalesce(b.total, 0)),
    ('Filed VAT due', coalesce(l.sales, 0) - coalesce(l.purchases, 0), f.vat_due)
  ) v(check_name, expected, actual)
  where c.vat_registered and (s.total is not null or b.total is not null or f.period_id is not null
    or exists (select 1 from journal_months j where j.company_id = p.company_id and j.period_id = p.id))
    and (v.check_name <> 'Filed VAT due' or f.period_id is not null)
), checks as (
  select 'Entry debit = credit / ' || entry_no as check_name, company_id, period_id, credit as expected, debit as actual from entry_totals
  union all select 'Entry has at least two lines / ' || entry_no, company_id, period_id, 2, least(line_count, 2) from entry_totals
  union all select 'Journal month debit = credit', company_id, period_id, journal_credit, journal_debit from month_totals
  union all select 'Balances debit = credit', company_id, period_id, balance_credit, balance_debit from month_totals
  union all select 'Assets = liabilities + equity + profit', company_id, period_id, claims_and_profit, assets from month_totals
  union all select 'Storno / ' || entry_no || ' / ' || code, company_id, period_id, 0, net from storno
  union all select check_name, company_id, period_id, expected, actual from vat_checks
), results as (
  select k.check_name, c.name || ' (' || c.id || ')' as company, to_char(make_date(p.year, p.month, 1), 'YYYY-MM') as period,
         k.expected::text, k.actual::text, case when k.expected = k.actual then 'PASS' else 'FAIL' end as result
  from checks k join companies c on c.id = k.company_id join public.periods p on p.id = k.period_id
)
select check_name, company, period, expected, actual, result
from (
  select r.*, 0 as summary_order from results r
  union all
  select 'Summary (expected: total checks, actual: failed checks)', null, null,
         count(*)::text, count(*) filter (where result = 'FAIL')::text,
         case when count(*) filter (where result = 'FAIL') = 0 then 'PASS' else 'FAIL' end, 1
  from results
) output
order by summary_order, result, company, period, check_name;
