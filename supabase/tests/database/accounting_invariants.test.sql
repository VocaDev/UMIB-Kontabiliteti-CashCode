-- Kontix #189: double-entry, VAT, Storno and the accounting equation through real postings.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('18910000-0000-0000-0000-00000000000a', 'a@accounting189.test'),
  ('18910000-0000-0000-0000-00000000000b', 'b@accounting189.test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18910000-0000-0000-0000-00000000000a"}', true);
select set_config('test.accounting_a', public.create_company('Accounting A', '810189001', null, true, '330189001', 2026)::text, true);
reset role;

-- Draft invoices as saved by the forms. Posting computes all amounts.
insert into public.partners (id, company_id, name, nui, kind) values
  ('18910000-0000-0000-0000-000000000011', current_setting('test.accounting_a')::uuid, 'Customer', '811189001', 'customer'),
  ('18910000-0000-0000-0000-000000000012', current_setting('test.accounting_a')::uuid, 'Supplier', '811189002', 'supplier');
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('18910000-0000-0000-0000-000000000021', current_setting('test.accounting_a')::uuid, 'sales', '18910000-0000-0000-0000-000000000011', 'draft-sale', '2026-11-05'),
  ('18910000-0000-0000-0000-000000000022', current_setting('test.accounting_a')::uuid, 'purchase', '18910000-0000-0000-0000-000000000012', 'BILL-1', '2026-11-12');
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select d.invoice::uuid, a.company_id, 1, d.description, 1, d.price, r.id, a.id, 0, 0
from (values
  ('18910000-0000-0000-0000-000000000021', 'Goods', 1000.00, 'standard', '7010'),
  ('18910000-0000-0000-0000-000000000022', 'Electricity', 50.00, 'reduced', '6200')
) d(invoice, description, price, rate, account)
join public.vat_rates r on r.code = d.rate and r.valid_to is null
join public.accounts a on a.company_id = current_setting('test.accounting_a')::uuid and a.code = d.account;

create function pg_temp.accounting_line(p_code text, p_debit text, p_credit text, p_vat text default null,
                                       p_role text default null, p_partner uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('account_id',
    (select id from public.accounts where company_id = current_setting('test.accounting_company')::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'vat_code_id', (select id from public.vat_codes where code = p_vat),
    'vat_role', p_role, 'partner_id', p_partner));
$$;
grant execute on function pg_temp.accounting_line(text, text, text, text, text, uuid) to authenticated;

set local role authenticated;
select set_config('test.accounting_company', current_setting('test.accounting_a'), true);
select public.post_entry(current_setting('test.accounting_a')::uuid, '2026-10-01', 'Opening capital', jsonb_build_array(
  pg_temp.accounting_line('2610', '5000.00', null), pg_temp.accounting_line('2650', '500.00', null),
  pg_temp.accounting_line('3010', null, '5500.00')), 'opening');
select public.post_invoice('18910000-0000-0000-0000-000000000021');
select public.post_invoice('18910000-0000-0000-0000-000000000022');
select public.post_entry(current_setting('test.accounting_a')::uuid, '2026-11-08', 'Cash sale', jsonb_build_array(
  pg_temp.accounting_line('2650', '236.00', null), pg_temp.accounting_line('7020', null, '200.00', 'out_18', 'base'),
  pg_temp.accounting_line('4720', null, '36.00', 'out_18', 'tax')));
select public.post_entry(current_setting('test.accounting_a')::uuid, '2026-11-10', 'Office supplies', jsonb_build_array(
  pg_temp.accounting_line('6600', '100.00', null, 'in_18', 'base', '18910000-0000-0000-0000-000000000012'),
  pg_temp.accounting_line('4710', '18.00', null, 'in_18', 'tax', '18910000-0000-0000-0000-000000000012'),
  pg_temp.accounting_line('2650', null, '118.00')));
select public.record_payment('18910000-0000-0000-0000-000000000022', 54.00, '2026-11-13', 'bank', '18910000-0000-0000-0000-000000000031');
select public.record_payment('18910000-0000-0000-0000-000000000021', 500.00, '2026-11-20', 'bank', '18910000-0000-0000-0000-000000000032');
select public.record_payment('18910000-0000-0000-0000-000000000021', 680.00, '2026-11-21', 'bank', '18910000-0000-0000-0000-000000000033');
select set_config('test.accounting_wrong_sale', public.post_entry(current_setting('test.accounting_a')::uuid, '2026-11-24',
  'Sale entered in error', jsonb_build_array(pg_temp.accounting_line('2650', '11.80', null),
    pg_temp.accounting_line('7020', null, '10.00', 'out_18', 'base'),
    pg_temp.accounting_line('4720', null, '1.80', 'out_18', 'tax')))::text, true);
select public.reverse_entry(current_setting('test.accounting_wrong_sale')::uuid, '2026-11-25', 'Duplicate cash sale');

-- Compare the books' two rates and totals with the signed tax lines used by Muaji.
create temp table accounting_vat as
with month as (
  select id, company_id, year, month from public.periods
  where company_id = current_setting('test.accounting_a')::uuid and year = 2026 and month = 11
), tax as (
  select v.vat_rate_code,
         case when v.kind = 'output' or (v.kind = 'reverse_charge' and po.account_id is not null)
              then l.credit - l.debit else 0 end as sales,
         case when v.kind in ('input', 'import') or (v.kind = 'reverse_charge' and pi.account_id is not null)
              then l.debit - l.credit else 0 end as purchases
  from month m join public.journal_entries e on e.company_id = m.company_id and e.period_id = m.id
  join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
  join public.vat_codes v on v.id = l.vat_code_id
  left join public.posting_accounts po on po.company_id = e.company_id and po.purpose = 'vat_output' and po.account_id = l.account_id
  left join public.posting_accounts pi on pi.company_id = e.company_id and pi.purpose = 'vat_input' and pi.account_id = l.account_id
  where l.vat_role = 'tax' and v.code <> 'in_no_credit'
), ledger_tax as (
  select array[coalesce(sum(sales) filter (where vat_rate_code = 'standard'), 0),
               coalesce(sum(sales) filter (where vat_rate_code = 'reduced'), 0), sum(sales),
               coalesce(sum(purchases) filter (where vat_rate_code = 'standard'), 0),
               coalesce(sum(purchases) filter (where vat_rate_code = 'reduced'), 0), sum(purchases)] as totals
  from tax
), sales_book as (
  select sum(k1) as k1, sum(k2) as k2, sum(c30) as total
  from month m join public.vat_sales_book s using (company_id, year, month)
), purchase_book as (
  select sum(k1) as k1, sum(k2) as k2, sum(c67) as total
  from month m join public.vat_purchase_book b using (company_id, year, month)
), filing as (
  select public.vat_return_preview(id) as preview from month
)
select array[s.k1, s.k2, s.total, b.k1, b.k2, b.total] as books, l.totals as ledger, f.preview
from sales_book s cross join purchase_book b cross join ledger_tax l left join filing f on true;
select is(books, ledger, 'VAT books agree with posted tax lines by direction and rate') from accounting_vat;
select is(array[(preview ->> 'sales_vat')::numeric, (preview ->> 'purchase_vat')::numeric, (preview ->> 'vat_due')::numeric],
  array[ledger[3], ledger[6], ledger[3] - ledger[6]], 'VAT filing preview agrees with posted output, input and net VAT') from accounting_vat;
select is(array[preview ->> 'sales_vat', preview ->> 'purchase_vat', preview ->> 'vat_due'],
  array['216.00', '22.00', '194.00'], 'Hand check: 216.00 output minus 22.00 deductible VAT is 194.00') from accounting_vat;

select set_config('request.jwt.claims', '{"sub":"18910000-0000-0000-0000-00000000000b"}', true);
select set_config('test.accounting_b', public.create_company('Accounting B', null, null, false, null, 2026)::text, true);
select set_config('test.accounting_company', current_setting('test.accounting_b'), true);
select set_config('test.accounting_wrong_amount', public.post_entry(current_setting('test.accounting_b')::uuid, '2026-11-09',
  'Cash sale to correct', jsonb_build_array(pg_temp.accounting_line('2650', '40.00', null),
    pg_temp.accounting_line('7010', null, '40.00')))::text, true);
select public.correct_entry(current_setting('test.accounting_wrong_amount')::uuid, jsonb_build_array(
  pg_temp.accounting_line('2650', '25.00', null), pg_temp.accounting_line('7010', null, '25.00')), 'Correct cash sale amount');
reset role;

-- Inspect both fixtures together, excluding every company outside this test.
create temp view accounting_entries as
select e.* from public.journal_entries e
where e.company_id in (current_setting('test.accounting_a')::uuid, current_setting('test.accounting_b')::uuid);
create temp view accounting_entry_totals as
select e.company_id, e.period_id, count(l.id) as line_count, sum(l.debit) as debit, sum(l.credit) as credit
from accounting_entries e left join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
group by e.company_id, e.period_id, e.id;

select is((select count(*) from accounting_entry_totals), 13::bigint, 'Both companies have all thirteen expected postings');
select is((select count(*) from accounting_entry_totals where line_count < 2 or debit is distinct from credit),
  0::bigint, 'Every entry has at least two lines and equal debits and credits');
select is((select count(*) from (select company_id, period_id from accounting_entry_totals
  group by company_id, period_id having sum(debit) <> sum(credit)) violations), 0::bigint, 'Journal totals balance per company and month');

create temp view accounting_months as
with balances as (
  select b.company_id, b.period_id, sum(b.debit) as debit, sum(b.credit) as credit,
         coalesce(sum(b.debit - b.credit) filter (where a.type = 'asset'), 0) as assets,
         coalesce(sum(b.credit - b.debit) filter (where a.type in ('liability', 'equity')), 0) as claims,
         coalesce(sum(b.credit - b.debit) filter (where a.type in ('revenue', 'expense')), 0) as profit
  from public.account_balances b join public.accounts a on a.id = b.account_id and a.company_id = b.company_id
  where b.company_id in (current_setting('test.accounting_a')::uuid, current_setting('test.accounting_b')::uuid)
  group by b.company_id, b.period_id
), journal_months as (
  select distinct company_id, period_id from accounting_entry_totals
)
select p.company_id, p.year, p.month, b.debit, b.credit, b.profit,
       sum(b.assets) over months as assets, sum(b.claims + b.profit) over months as claims_and_profit
from journal_months j full join balances b using (company_id, period_id)
join public.periods p on p.id = coalesce(j.period_id, b.period_id)
window months as (partition by p.company_id order by p.year, p.month);

select is((select count(*) from accounting_months where debit is null or debit <> credit),
  0::bigint, 'Account balance totals exist and balance for every company and month with postings');
select is((select count(*) from accounting_entries where reversal_of is not null), 2::bigint, 'Storno and correction each create a reversal');
select is((select count(*) from (
  select r.id, l.account_id from accounting_entries r
  join public.journal_lines l on l.company_id = r.company_id and l.entry_id in (r.id, r.reversal_of)
  where r.reversal_of is not null group by r.id, l.account_id having sum(l.debit - l.credit) <> 0
) violations), 0::bigint, 'Every original and Storno pair nets to zero per account');
select is((select count(*) from accounting_months where assets is null or assets <> claims_and_profit),
  0::bigint, 'Assets equal liabilities plus equity and cumulative profit for both companies at each month-end');
select is((select array[profit, assets] from accounting_months
  where company_id = current_setting('test.accounting_a')::uuid and year = 2026 and month = 11),
  array[1050.00, 6766.00], 'Hand check: November profit is 1050.00 and ending assets are 6766.00');

select * from finish();
rollback;
