-- Kontix #392: the quarter of a small business. ATK's worked examples, income counted when it is received, one return
-- per quarter that a Storno opens again, and the books of a business without VAT.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

insert into auth.users (id, email) values
  ('9a000000-0000-0000-0000-000000000001', 'a@small.kontix'),
  ('9a000000-0000-0000-0000-000000000002', 'b@small.kontix'),
  ('9a000000-0000-0000-0000-000000000003', 'o@small.kontix');
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.a', public.create_company('Berberi Dardania', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-000000000002"}', true);
select set_config('test.b', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.a')::uuid, '9a000000-0000-0000-0000-000000000003', 'owner');
insert into public.partners (id, company_id, name, nui, kind) values
  ('9b000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'Hotel Bjeshka', '811000001', 'customer');

create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.a')::uuid and a.code = p_code;
$$;
create function pg_temp.balance(p_code text) returns numeric language sql as $$
  select coalesce(sum(l.debit - l.credit), 0) from public.journal_lines l where l.account_id = pg_temp.acc(p_code);
$$;
create function pg_temp.income(p_from date, p_to date) returns text language sql as $$
  select string_agg(i.source || ' ' || i.amount, ', ' order by i.source) from public.received_income(current_setting('test.a')::uuid, p_from, p_to) i;
$$;
create function pg_temp.tax(p_form text, p_on date, p_trade numeric, p_services numeric, p_rent numeric) returns text language sql as $$
  select t.tax || ' ' || t.pension from public.small_tax(p_form, p_on, p_trade, p_services, p_rent) t;
$$;
create function pg_temp.post(p_date date, p_lines jsonb) returns uuid language sql as $$
  select public.post_entry(current_setting('test.a')::uuid, p_date, 'Prova', (select jsonb_agg(jsonb_build_object(
    'account_id', pg_temp.acc(x ->> 0), 'debit', x ->> 1, 'credit', x ->> 2, 'partner_id', x ->> 3)) from jsonb_array_elements(p_lines) x));
$$;
create function pg_temp.declare_(p_quarter int, p_activities jsonb) returns uuid language sql as $$
  select public.declare_quarter(current_setting('test.a')::uuid, 2026, p_quarter, p_activities);
$$;
create function pg_temp.standing(p_quarter int) returns text language sql as $$
  select q.received || ' ' || q.trade || '/' || q.services || '/' || q.rent || ' ' || q.tax || '+' || q.pension
  from public.standing_quarter_returns(current_setting('test.a')::uuid) q where q.year = 2026 and q.quarter = p_quarter;
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------------------
-- ATK's examples (seminar of February 2025)
-- ---------------------------------------------------------------------------
select is(pg_temp.tax('company', '2026-09-30', 5000, 2000, 1000), '420.00 0.00', 'QS: 150 + 180 + 90 = 420.00');
select is(pg_temp.tax('individual', '2026-09-30', 5000, 2000, 0), '330.00 150.00', 'IS, example 1: 330.00; a third is under 30% of the wage of 500');
select is(pg_temp.tax('individual', '2026-09-30', 2000, 800, 0), '132.00 150.00', 'IS, example 2: 132.00');
select is(pg_temp.tax('individual', '2026-09-30', 500, 200, 0), '37.50 150.00', 'IS, example 3: 33.00 is raised to 37.50');
select is(pg_temp.tax('individual', '2026-03-31', 500, 200, 0), '37.50 127.50', 'The minimum wage was 425 until June 2026');
select is(pg_temp.tax('individual', '2026-09-30', 20000, 0, 0), '600.00 200.00', 'A bigger tax: the pension is a third of it');
select is(pg_temp.tax('company', '2026-09-30', 0, 0, 0), '0.00 0.00', 'Nothing without income');
select is(pg_temp.tax('individual', '2026-09-30', 0, 0, 0), '0.00 0.00', 'nor a pension');
select is(pg_temp.tax('company', '2026-09-30', 0, 0, 1000), '90.00 0.00', 'The minimum isn''t for rent alone');

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'public.quarter_returns', 'insert')
  and not has_table_privilege('authenticated', 'public.quarter_returns', 'update')
  and not has_table_privilege('authenticated', 'public.small_business_rates', 'update')
  and not has_table_privilege('anon', 'public.quarter_returns', 'select'), 'Nobody writes a return or the rates directly');
select ok(not has_function_privilege('anon', 'public.declare_quarter(uuid, int, int, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.received_income(uuid, date, date)', 'execute')
  and not has_function_privilege('anon', 'public.small_tax(text, date, numeric, numeric, numeric)', 'execute')
  and not has_function_privilege('anon', 'public.standing_quarter_returns(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.small_sales_book(uuid, date, date)', 'execute')
  and not has_function_privilege('anon', 'public.small_purchase_book(uuid, date, date)', 'execute'), 'Not for visitors');

-- An invoice of 600.00 for services, posted below
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('9c000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'sales', '9b000000-0000-0000-0000-000000000001', 'draft-1', '2026-02-10');
insert into public.invoice_lines (company_id, invoice_id, line_no, description, quantity, unit_price, account_id, net, vat)
values (current_setting('test.a')::uuid, '9c000000-0000-0000-0000-000000000001', 1, 'Shërbime', 1, 600, pg_temp.acc('7020'), 0, 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-000000000001"}', true);

-- ---------------------------------------------------------------------------
-- Income counts when it is received
-- ---------------------------------------------------------------------------
select pg_temp.post('2026-01-01', '[["2410","300.00","0"],["3010","0","300.00"]]');
select pg_temp.post('2026-02-01', '[["2650","1000.00","0"],["7010","0","1000.00"]]');
select public.post_invoice('9c000000-0000-0000-0000-000000000001');
select is(pg_temp.income('2026-01-01', '2026-03-31'), 'debts 0.00, other 0.00, products 1000.00, services 0.00',
  'A sale in cash counts; an invoice nobody paid doesn''t');
select public.record_payment('9c000000-0000-0000-0000-000000000001', 200, '2026-03-05', 'bank', gen_random_uuid());
select public.record_payment('9c000000-0000-0000-0000-000000000001', 400, '2026-04-05', 'bank', gen_random_uuid());
select is(pg_temp.income('2026-01-01', '2026-03-31'), 'debts 0.00, other 0.00, products 1000.00, services 200.00', 'What was paid in March is of the first quarter');
select is(pg_temp.income('2026-04-01', '2026-06-30'), 'debts 0.00, other 0.00, products 0.00, services 400.00', 'and the rest of the second');
select set_config('test.debt', public.collect_customer_balance(current_setting('test.a')::uuid, null, 300, '2026-02-15', 'cash', gen_random_uuid())::text, true);
select is(pg_temp.income('2026-01-01', '2026-03-31'), 'debts 300.00, other 0.00, products 1000.00, services 200.00', 'A debt from before Kontix is income of an unknown kind');
select set_config('test.sale', pg_temp.post('2026-03-10', '[["2650","50.00","0"],["7010","0","50.00"]]')::text, true);
select public.reverse_entry(current_setting('test.sale')::uuid, '2026-03-11', 'gabim');
select is(pg_temp.income('2026-01-01', '2026-03-31'), 'debts 300.00, other 0.00, products 1000.00, services 200.00', 'A sale and its Storno are nothing');
select pg_temp.post('2026-03-12', '[["2650","40.00","0"],["2410","60.00","0"],["7010","0","100.00"]]');
select is(pg_temp.income('2026-01-01', '2026-03-31'), 'debts 300.00, other 0.00, products 1040.00, services 200.00', 'A sale paid in part counts that part');

-- ---------------------------------------------------------------------------
-- Declaring
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.declare_(1, '{"products":"trade","services":"services","debts":"none"}')$$, 'P0001', 'KX007', 'Only a small business declares this');
update public.companies set tax_regime = 'small' where id = current_setting('test.a')::uuid;
select is((select tax_regime from public.companies where id = current_setting('test.a')::uuid), 'small', 'The admin chooses it in Cilësimet');
select throws_ok($$select pg_temp.declare_(1, '{"products":"trade","services":"services"}')$$, 'P0001', 'KX007', 'Every income needs an answer');
select throws_ok($$select pg_temp.declare_(1, '{"products":"trade","services":"services","debts":"gift"}')$$, 'P0001', 'KX007', 'and one of the four');
select set_config('test.q1', pg_temp.declare_(1, '{"products":"trade","services":"services","debts":"trade"}')::text, true);
select is(pg_temp.standing(1), '1540.00 1340.00/200.00/0.00 58.20+0.00', '1,340 x 3% + 200 x 9% = 58.20');
select is((select e.source || ' ' || e.entry_date || ' ' || string_agg(a.code || ':' || l.debit || '/' || l.credit, ',' order by l.line_no)
           from public.quarter_returns q join public.journal_entries e on e.id = q.entry_id join public.journal_lines l on l.entry_id = e.id
           join public.accounts a on a.id = l.account_id where q.id = current_setting('test.q1')::uuid group by e.id),
  'tax 2026-03-31 6900:58.20/0.00,4410:0.00/58.20', 'A company''s tax is its cost, on the last day of the quarter');
select throws_ok($$select pg_temp.declare_(1, '{"products":"trade","services":"services","debts":"trade"}')$$, 'P0001', 'KX010', 'Once a quarter');
select lives_ok(format('select public.reverse_entry(%L, %L, %L)', (select entry_id from public.quarter_returns where id = current_setting('test.q1')::uuid), '2026-04-01', 'gabim'), 'A wrong return is reversed');
select is(pg_temp.standing(1), null, 'and the quarter waits again');
update public.companies set legal_form = 'individual' where id = current_setting('test.a')::uuid;
select throws_ok($$select pg_temp.declare_(1, '{"products":"rent","services":"services","debts":"none"}')$$, 'P0001', 'KX007', 'Rent isn''t on the form of an individual business');
select pg_temp.declare_(1, '{"products":"trade","services":"services","debts":"none"}');
select is(pg_temp.standing(1), '1540.00 1040.00/200.00/0.00 49.20+127.50', 'An individual business also pays the pension');
select is(pg_temp.balance('3600') || ' ' || pg_temp.balance('6900') || ' ' || pg_temp.balance('4410'), '176.70 0.00 -176.70',
  'The owner''s tax and pension are his drawings, not a cost');
select public.pay_payroll_balance(current_setting('test.a')::uuid, 'income_tax', 176.70, '2026-04-10', 'bank', gen_random_uuid());
select is(pg_temp.balance('4410'), 0.00, 'It is paid from Shpenzimet');

-- What is owed to suppliers abroad (4020) is paid by the same function (#330)
select pg_temp.post('2026-04-11', '[["6830","100.00","0"],["4020","0","100.00"]]');
select public.pay_payroll_balance(current_setting('test.a')::uuid, 'foreign_suppliers', 60.00, '2026-04-12', 'bank', gen_random_uuid());
select is(pg_temp.balance('4020'), -40.00, 'An advert bought abroad can be paid in part');
select throws_ok($$select public.pay_payroll_balance(current_setting('test.a')::uuid, 'foreign_suppliers', 40.01, '2026-04-12', 'cash', gen_random_uuid())$$,
  'P0001', 'KX007', 'never more than is owed');
select lives_ok($$select public.pay_payroll_balance(current_setting('test.a')::uuid, 'foreign_suppliers', 40.00, '2026-04-12', 'cash', gen_random_uuid())$$, 'and in cash');
select is(pg_temp.balance('4020'), 0.00, 'until nothing is left');
select is((select string_agg(code || ' ' || name_sq, ', ' order by code) from public.accounts
           where company_id = current_setting('test.a')::uuid and code in ('2610', '2620')),
  '2610 Banka, 2620 Banka, llogaria e dytë', 'A new company''s bank accounts name no bank');

-- A quarter without income: the return is kept, nothing is posted, and it can be done again
select set_config('test.q3', pg_temp.declare_(3, '{}')::text, true);
select is(pg_temp.standing(3), '0.00 0.00/0.00/0.00 0.00+0.00', 'A quarter without income is declared too');
select is((select entry_id from public.quarter_returns where id = current_setting('test.q3')::uuid), null, 'with nothing in the books');
select pg_temp.post('2026-09-01', '[["2650","100.00","0"],["7020","0","100.00"]]');
select pg_temp.declare_(3, '{"services":"services"}');
select is(pg_temp.standing(3), '100.00 0.00/100.00/0.00 37.50+150.00', 'Income found later is declared again');
select throws_ok($$select public.declare_quarter(current_setting('test.a')::uuid, 2028, 4, '{}')$$, 'P0001', 'KX007', 'Not a quarter that isn''t over');
select throws_ok($$select pg_temp.declare_(5, '{}')$$, 'P0001', 'KX007', 'There are four quarters');

-- ---------------------------------------------------------------------------
-- The books of a business without VAT
-- ---------------------------------------------------------------------------
select pg_temp.post('2026-02-03', '[["2100","70.00","0"],["6400","20.00","0"],["1200","500.00","0"],["2610","0","590.00"]]');
select is((select string_agg(b.a || '/' || b.b || '/' || b.c, ',' order by b.entry_date) from public.small_purchase_book(current_setting('test.a')::uuid, '2026-01-01', '2026-03-31') b),
  '70.00/20.00/500.00', 'Goods, expenses and equipment; the tax isn''t a purchase');
select is((select string_agg(b.a || ' ' || coalesce(b.partner_nui, '-'), ', ' order by b.entry_date) from public.small_sales_book(current_setting('test.a')::uuid, '2026-02-01', '2026-02-28') b),
  '1000.00 -, 600.00 811000001', 'The sales by the date of the document, paid or not');

-- ---------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-000000000003"}', true);
select throws_ok($$select pg_temp.declare_(2, '{"services":"services"}')$$, 'P0001', 'KX006', 'The CEO only reads');
select is(pg_temp.standing(3), '100.00 0.00/100.00/0.00 37.50+150.00', 'and he does read');
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-000000000002"}', true);
select throws_ok($$select pg_temp.declare_(2, '{"services":"services"}')$$, 'P0001', 'KX006', 'Not another company');
select is(pg_temp.standing(3), null, 'which sees no return');
select is(pg_temp.income('2026-01-01', '2026-12-31'), 'debts 0.00, other 0.00, products 0.00, services 0.00', 'no income');
select is((select count(*)::int from public.small_sales_book(current_setting('test.a')::uuid, '2026-01-01', '2026-12-31')), 0, 'and no book');
reset role;
select throws_ok($$update public.quarter_returns set tax = 1$$, 'P0001', 'KX011', 'Returns are append-only');

select * from finish();
rollback;
