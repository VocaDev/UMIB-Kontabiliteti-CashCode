-- Kontix #229, part 2: year_close_check and close_year.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Fixture. A is the admin of Furra (2025, not VAT-registered), C its accountant. B is the admin of Market
-- (2025, VAT-registered, with an employee and a fixed asset) and of Studio (2025, nothing posted).
insert into auth.users (id, email, email_confirmed_at) values
  ('9c000000-0000-0000-0000-00000000000a', 'a@close.test', now()),
  ('9c000000-0000-0000-0000-00000000000b', 'b@close.test', now()),
  ('9c000000-0000-0000-0000-00000000000c', 'c@close.test', now());

create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9c000000-0000-0000-0000-0000000000' || p_letter)::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
create function pg_temp.line(p_company text, p_code text, p_debit text, p_credit text, p_vat text default null, p_role text default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('account_id',
    (select id from public.accounts where company_id = current_setting(p_company)::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'vat_code_id', (select id from public.vat_codes where code = p_vat), 'vat_role', p_role));
$$;
grant execute on function pg_temp.line(text, text, text, text, text, text) to authenticated;
-- Seals the months of a company's year from January to p_last, in order.
create function pg_temp.seal_to(p_company text, p_year int, p_last int) returns void language plpgsql as $$
declare r record;
begin
  for r in select id from public.periods where company_id = current_setting(p_company)::uuid and year = p_year
           and month <= p_last order by month loop
    perform public.seal_period(r.id, 'Mbyllur');
  end loop;
end;
$$;
grant execute on function pg_temp.seal_to(text, int, int) to authenticated;
create function pg_temp.kinds(p_company text, p_year int) returns text language sql as $$
  select string_agg(distinct b ->> 'kind', ',' order by b ->> 'kind')
  from jsonb_array_elements(public.year_close_check(current_setting(p_company)::uuid, p_year) -> 'blockers') b;
$$;
grant execute on function pg_temp.kinds(text, int) to authenticated;

set local role authenticated;
select pg_temp.as_user('0a');
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2025)::text, true);
select pg_temp.as_user('0b');
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2025)::text, true);
select set_config('test.studio', public.create_company('Studio Lumi', null, null, false, null, 2025)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '9c000000-0000-0000-0000-00000000000c', 'accountant');
set local role authenticated;

-- Furra's year: a sale of 1,000.00 in March and office supplies of 300.00 in April: a profit of 700.00.
select pg_temp.as_user('0a');
select public.post_entry(current_setting('test.furra')::uuid, '2025-03-10', 'Shitje',
  jsonb_build_array(pg_temp.line('test.furra', '2650', '1000.00', null), pg_temp.line('test.furra', '7010', null, '1000.00')));
select public.post_entry(current_setting('test.furra')::uuid, '2025-04-10', 'Materiale zyre',
  jsonb_build_array(pg_temp.line('test.furra', '6600', '300.00', null), pg_temp.line('test.furra', '2650', null, '300.00')));

-- ---- Refusals before the months are sealed ----
select throws_ok($$select public.close_year(current_setting('test.furra')::uuid, 2025)$$, 'P0001', 'KX008',
  'A close with open months: KX008');
select is(pg_temp.kinds('test.furra', 2025), 'month_open', 'year_close_check names the open months');
select is((select count(*)::int from jsonb_array_elements(public.year_close_check(current_setting('test.furra')::uuid, 2025) -> 'blockers')),
  11, 'one for each month from January to November');
select throws_ok(format('select public.close_year(%L::uuid, %s)', current_setting('test.furra'), extract(year from now())::int),
  'P0001', 'KX017', 'A year that hasn''t ended: KX017');
select throws_ok($$select public.close_year(current_setting('test.furra')::uuid, 1999)$$, 'P0001', 'KX007', 'A year that can''t be one: KX007');
select pg_temp.as_user('0c');
select throws_ok($$select public.close_year(current_setting('test.furra')::uuid, 2025)$$, 'P0001', 'KX006',
  'The accountant can''t close the year: admin only');
select ok((public.year_close_check(current_setting('test.furra')::uuid, 2025) ->> 'ready') is not null, 'but reads what blocks it');
select pg_temp.as_user('0b');
select throws_ok($$select public.close_year(current_setting('test.furra')::uuid, 2025)$$, 'P0001', 'KX006',
  'Company B can''t close Furra''s year');
select throws_ok($$select public.year_close_check(current_setting('test.furra')::uuid, 2025)$$, 'P0001', 'KX006',
  'nor read what blocks it');

-- ---- Market: VAT, payroll and depreciation not done ----
select public.post_entry(current_setting('test.market')::uuid, '2025-02-10', 'Shitje me TVSH', jsonb_build_array(
  pg_temp.line('test.market', '2650', '118.00', null), pg_temp.line('test.market', '7020', null, '100.00', 'out_18', 'base'),
  pg_temp.line('test.market', '4720', null, '18.00', 'out_18', 'tax')));
insert into public.employees (company_id, name, gross, start_date)
values (current_setting('test.market')::uuid, 'Drita', 800.00, '2025-11-01');
insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
select current_setting('test.market')::uuid, 'Furra', '2025-10-15', 1200.00, 5,
  (select id from public.accounts where company_id = current_setting('test.market')::uuid and code = '1200'),
  (select id from public.accounts where company_id = current_setting('test.market')::uuid and code = '1290'),
  (select id from public.accounts where company_id = current_setting('test.market')::uuid and code = '6300');
select is((select string_agg((b ->> 'kind') || ':' || (b ->> 'month'), ',' order by b ->> 'kind', (b ->> 'month')::int)
           from jsonb_array_elements(public.year_close_check(current_setting('test.market')::uuid, 2025) -> 'blockers') b
           where b ->> 'kind' in ('vat', 'payroll', 'depreciation')),
  'depreciation:11,depreciation:12,payroll:11,payroll:12,vat:2',
  'VAT for the month with VAT lines, payroll for the months with an employee, depreciation from the month after purchase');

-- ---- Studio: every month sealed, December too ----
select pg_temp.seal_to('test.studio', 2025, 12);
select is(pg_temp.kinds('test.studio', 2025), 'december_sealed', 'A sealed December is named');
select throws_ok($$select public.close_year(current_setting('test.studio')::uuid, 2025)$$, 'P0001', 'KX004',
  'and can''t take the closing entry: KX004');

-- ---- Furra closes ----
select pg_temp.as_user('0a');
select pg_temp.seal_to('test.furra', 2025, 11);
-- A draft waiting in December: December's checklist isn't ready.
reset role;
insert into public.entry_drafts (company_id, source, entry_date, description)
values (current_setting('test.furra')::uuid, 'manual', '2025-12-20', 'Pret miratimin');
set local role authenticated;
select is(pg_temp.kinds('test.furra', 2025), 'december_not_ready', 'A draft waiting in December: December isn''t ready');
select throws_ok($$select public.close_year(current_setting('test.furra')::uuid, 2025)$$, 'P0001', 'KX024',
  'and the close is refused: KX024');
reset role;
delete from public.entry_drafts where company_id = current_setting('test.furra')::uuid and description = 'Pret miratimin';
set local role authenticated;
select is(public.year_close_check(current_setting('test.furra')::uuid, 2025) -> 'blockers', '[]'::jsonb,
  'January to November sealed and December ready: nothing blocks');
select is(public.close_year(current_setting('test.furra')::uuid, 2025) ->> 'result', '700.00', 'The admin closes 2025: a profit of 700.00');

reset role;
create temp table closing as
select e.* from public.journal_entries e where e.company_id = current_setting('test.furra')::uuid and e.source = 'closing';
create temp table year_bal as
select a.code, a.type, sum(b.debit - b.credit) as bal
from public.account_balances b
join public.accounts a on a.id = b.account_id
join public.periods p on p.id = b.period_id
where b.company_id = current_setting('test.furra')::uuid and p.year = 2025
group by a.code, a.type;

select is((select count(*)::int from closing), 1, 'One closing entry');
select is((select entry_date from closing), '2025-12-31'::date, 'on 31 December');
select is((select string_agg(a.code || ' ' || l.debit || '/' || l.credit, ', ' order by a.code)
           from public.journal_lines l join public.accounts a on a.id = l.account_id where l.entry_id = (select id from closing)),
  '3400 0.00/700.00, 6600 0.00/300.00, 7010 1000.00/0.00', 'It zeroes revenue and expenses and moves the result to 3400');
select is((select count(*)::int from year_bal where type in ('revenue', 'expense') and bal <> 0), 0,
  'Every revenue and expense account of 2025 is zero');
select is((select sum(debit) = sum(credit) from public.account_balances where company_id = current_setting('test.furra')::uuid),
  true, 'The trial balance still balances after the close');
select is((select status from public.periods where company_id = current_setting('test.furra')::uuid and year = 2025 and month = 12),
  'sealed', 'December is sealed');
select ok((select month_hash = public.ledger_hash(
             (select string_agg(e.hash, chr(10) order by e.seq) from public.journal_entries e
              where e.period_id = p.id))
           from public.periods p where p.company_id = current_setting('test.furra')::uuid and p.year = 2025 and p.month = 12),
  'with the closing entry in its month hash');
select is((select array[result::text, (closing_entry_id = (select id from closing))::text]
           from public.fiscal_years where company_id = current_setting('test.furra')::uuid and year = 2025),
  array['700.00', 'true'], 'fiscal_years keeps the closed year, its result and the closing entry');
select is((select opening_balances from public.fiscal_years where company_id = current_setting('test.furra')::uuid and year = 2025),
  jsonb_build_array(
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2650'),
                       'code', '2650', 'debit', '700.00', 'credit', '0.00'),
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '3400'),
                       'code', '3400', 'debit', '0.00', 'credit', '700.00')),
  'and where 2026 opens: cash 700.00 and retained earnings 700.00');
select is((select count(*)::int from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and status = 'open'),
  12, 'The twelve months of 2026 are open');
select is((select count(*)::int from public.journal_entries e join public.periods p on p.id = e.period_id
           where e.company_id = current_setting('test.furra')::uuid and p.year = 2026), 0,
  'and no opening entry is posted: the balances already carry into 2026');
select is((select count(*)::int from public.audit_log where company_id = current_setting('test.furra')::uuid and action = 'close_year'),
  1, 'The close has its audit row');

set local role authenticated;
select pg_temp.as_user('0a');
select throws_ok($$select public.close_year(current_setting('test.furra')::uuid, 2025)$$, 'P0001', 'KX010', 'A second close: KX010');
select is(pg_temp.kinds('test.furra', 2025), 'closed', 'and the check says it is closed');
select throws_ok($$insert into public.fiscal_years (company_id, year, result, opening_balances) values (current_setting('test.furra')::uuid, 2024, 0, '[]')$$,
  '42501', null, 'Nobody writes fiscal_years directly');
select pg_temp.as_user('0b');
select is((select count(*)::int from public.fiscal_years), 0, 'Company B reads none of Furra''s closed years');

select * from finish();
rollback;
