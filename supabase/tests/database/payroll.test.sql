-- Kontix #215: Pagat. payroll_amounts, payroll_preview, post_payroll and the employees' RLS.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

-- Fixture. A is admin of Furra, C its accountant, O its owner; B is admin of Market.
insert into auth.users (id, email) values
  ('9a000000-0000-0000-0000-00000000000a', 'a@payroll.test'),
  ('9a000000-0000-0000-0000-00000000000b', 'b@payroll.test'),
  ('9a000000-0000-0000-0000-00000000000c', 'c@payroll.test'),
  ('9a000000-0000-0000-0000-00000000000d', 'o@payroll.test');
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"9a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '9a000000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '9a000000-0000-0000-0000-00000000000d', 'owner');
select set_config('test.dec', (select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 12)::text, true);
select set_config('test.nov', (select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 11)::text, true);
select set_config('test.market_dec', (select id from public.periods where company_id = current_setting('test.market')::uuid and year = 2026 and month = 12)::text, true);

create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9a000000-0000-0000-0000-0000000000' || p_letter)::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
create function pg_temp.amounts(p_gross numeric) returns text language sql as $$
  select concat_ws('/', employee_pension, taxable, wage_tax, net, employer_pension) from public.payroll_amounts(p_gross, '2026-12-31');
$$;
grant execute on function pg_temp.amounts(numeric) to authenticated;

-- ---- The calculation ----
select is(pg_temp.amounts(800), '40.00/760.00/47.00/713.00/40.00', '800.00: pension 40.00, tax 47.00, net 713.00 (ATK''s example), employer 40.00');
select is(pg_temp.amounts(250), '12.50/237.50/0.00/237.50/12.50', '250.00: under the first band, no tax');
select is(pg_temp.amounts(500), '25.00/475.00/18.50/456.50/25.00', '500.00: 8 % of 200 and 10 % of 25');
select is(pg_temp.amounts(333.33), '16.67/316.66/5.33/311.33/16.67', '333.33: each amount half up to cents');
select throws_ok($$select * from public.payroll_amounts(800, '2025-12-31')$$, 'P0001', 'KX007', 'No rates before 2026: KX007');
select throws_ok($$select * from public.payroll_amounts(800.001, '2026-12-31')$$, 'P0001', 'KX007', 'A gross with 3 decimals: KX007');
select throws_ok($$select * from public.payroll_amounts(0, '2026-12-31')$$, 'P0001', 'KX007', 'A zero gross: KX007');
insert into public.payroll_rates (kind, valid_from, from_amount, rate) values
  ('wage_tax', '2027-01-01', 0, 0), ('wage_tax', '2027-01-01', 300, 8), ('wage_tax', '2027-01-01', 500, 10);
select is((select wage_tax from public.payroll_amounts(800, '2027-01-31')), 42.00::numeric,
  'The rates are data: new bands from 2027 change 2027 (8 % of 200 and 10 % of 260)');
select is((select wage_tax from public.payroll_amounts(800, '2026-12-31')), 47.00::numeric, 'and leave 2026 as it was');

-- ---- Employees ----
set local role authenticated;
select pg_temp.as_user('0a');
insert into public.employees (company_id, name, gross, start_date) values
  (current_setting('test.furra')::uuid, 'Arta', 800, '2026-01-01'),
  (current_setting('test.furra')::uuid, 'Blerta', 450, '2026-12-10');
insert into public.employees (company_id, name, gross, start_date, end_date) values
  (current_setting('test.furra')::uuid, 'Dren', 600, '2026-03-01', '2026-11-30');
insert into public.employees (company_id, name, gross, start_date) values
  (current_setting('test.furra')::uuid, 'Gent', 700, '2027-01-04');
select is((select count(*)::int from public.employees), 4, 'The admin adds employees');
select pg_temp.as_user('0d');
select throws_ok($$insert into public.employees (company_id, name, gross, start_date) values (current_setting('test.furra')::uuid, 'X', 500, '2026-01-01')$$,
  '42501', null, 'The owner can''t add one');
select is((select count(*)::int from public.employees), 4, 'but sees them');
select pg_temp.as_user('0b');
select is((select count(*)::int from public.employees), 0, 'Company B sees none of Furra''s employees');
select throws_ok($$select public.payroll_preview(current_setting('test.dec')::uuid)$$, 'P0001', 'KX006', 'nor its payroll');

-- ---- The month before posting ----
select pg_temp.as_user('0d');
select set_config('test.preview', public.payroll_preview(current_setting('test.dec')::uuid)::text, true);
select is((select string_agg(p ->> 'name', ',') from jsonb_array_elements(current_setting('test.preview')::jsonb -> 'employees') p), 'Arta,Blerta',
  'December pays Arta and Blerta (started on the 10th), not Dren (left in November) nor Gent (starts in January)');
select is(current_setting('test.preview')::jsonb -> 'totals',
  '{"gross": "1250.00", "employee_pension": "62.50", "wage_tax": "61.20", "net": "1126.30", "employer_pension": "62.50"}'::jsonb,
  'The totals: Blerta''s 450.00 gives 22.50, 14.20 and 413.30');
select is((select string_agg(p ->> 'name', ',') from jsonb_array_elements(current_setting('test.preview')::jsonb -> 'employees') p where (p ->> 'below_minimum')::boolean),
  'Blerta', 'Blerta is below the minimum wage of 500.00');
select is(current_setting('test.preview')::jsonb -> 'payments',
  '[{"kind": "wm", "amount": "61.20", "due": "2027-01-15"}, {"kind": "cm", "amount": "125.00", "due": "2027-01-15"}, {"kind": "net", "amount": "1126.30", "due": null}]'::jsonb,
  'The payments: WM 61.20 and CM 125.00 in EDI by 15 January, and the net pay');

-- ---- Posting ----
select throws_ok($$select public.post_payroll(current_setting('test.dec')::uuid)$$, 'P0001', 'KX006', 'The owner can''t post the month');
select pg_temp.as_user('0b');
select throws_ok($$select public.post_payroll(current_setting('test.dec')::uuid)$$, 'P0001', 'KX006', 'nor company B');
select throws_ok($$select public.post_payroll(current_setting('test.market_dec')::uuid)$$, 'P0001', 'KX007', 'B''s own month has nobody to pay: KX007');
select pg_temp.as_user('0c');
select lives_ok($$select set_config('test.run', public.post_payroll(current_setting('test.dec')::uuid)::text, true)$$, 'The accountant posts December');
select is((select string_agg(a.code || ':' || l.debit || ':' || l.credit, ',' order by l.line_no)
           from public.payroll_runs r join public.journal_lines l on l.entry_id = r.entry_id join public.accounts a on a.id = l.account_id
           where r.id = current_setting('test.run')::uuid),
  '6100:1250.00:0.00,6110:62.50:0.00,4110:0.00:1126.30,4210:0.00:61.20,4310:0.00:125.00',
  'One entry: gross and the employer''s pension against the net, the tax and both pensions');
select is((select sum(l.debit) - sum(l.credit) from public.payroll_runs r join public.journal_lines l on l.entry_id = r.entry_id
           where r.id = current_setting('test.run')::uuid), 0.00::numeric, 'It balances to the cent (1312.50 each side)');
select is((select e.source || ' ' || e.entry_date from public.payroll_runs r join public.journal_entries e on e.id = r.entry_id
           where r.id = current_setting('test.run')::uuid), 'payroll 2026-12-31', 'Source payroll, on the last day of the month');
select throws_ok($$select public.post_payroll(current_setting('test.dec')::uuid)$$, 'P0001', 'KX010', 'A second run for December: KX010');

select pg_temp.as_user('0a');
update public.employees set gross = 900 where name = 'Arta';
select is((select string_agg(p ->> 'name' || ':' || (p ->> 'gross'), ',') from jsonb_array_elements(public.payroll_preview(current_setting('test.dec')::uuid) -> 'employees') p),
  'Arta:800.00,Blerta:450.00', 'After posting, the month shows what was posted, even when a gross changes later');
select is(public.payroll_preview(current_setting('test.dec')::uuid) ->> 'run_id', current_setting('test.run'), 'with the run''s id');
select throws_ok($$update public.payroll_lines set net = 1 where run_id = current_setting('test.run')::uuid$$, '42501', null,
  'Nobody changes a posted line');
select ok(not has_table_privilege('authenticated', 'public.payroll_runs', 'insert'), 'nor writes a run directly');

-- ---- A reversed payroll opens the month again ----
-- Arta's gross was typed wrong: 900.00, changed above after the month was posted.
savepoint posted;
select pg_temp.as_user('0c');
select public.reverse_entry((select entry_id from public.payroll_runs where id = current_setting('test.run')::uuid), '2026-12-31', 'Paga e gabuar');
select is((select (x ->> 'run_id') is null and (x ->> 'entry_id') is null from public.payroll_preview(current_setting('test.dec')::uuid) x), true,
  'After the Storno, December counts as not posted');
select is((select string_agg(p ->> 'name' || ':' || (p ->> 'gross'), ',') from jsonb_array_elements(public.payroll_preview(current_setting('test.dec')::uuid) -> 'employees') p),
  'Arta:900.00,Blerta:450.00', 'and shows what would be posted now');
select lives_ok($$select set_config('test.run2', public.post_payroll(current_setting('test.dec')::uuid)::text, true)$$, 'so it is posted again');
select is(public.payroll_preview(current_setting('test.dec')::uuid) ->> 'run_id', current_setting('test.run2'), 'The month shows the new run');
select is((select sum(l.debit - l.credit) from public.journal_lines l join public.accounts a on a.id = l.account_id
           join public.journal_entries e on e.id = l.entry_id
           where e.company_id = current_setting('test.furra')::uuid and a.code = '6100'), 1350.00::numeric, 'The books have the gross once: 1350.00');
select throws_ok($$select public.post_payroll(current_setting('test.dec')::uuid)$$, 'P0001', 'KX010', 'A third run: KX010');
select is((select count(*)::int from public.payroll_runs), 2, 'The reversed run stays in the history');
select is((select string_agg(distinct l.gross::text, ',' order by l.gross::text) from public.payroll_lines l where l.run_id = current_setting('test.run')::uuid),
  '450.00,800.00', 'with its lines as they were');
rollback to savepoint posted;

-- ---- A sealed month ----
reset role;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'test' where id = current_setting('test.nov')::uuid;
set local role authenticated;
select pg_temp.as_user('0a');
select throws_ok($$select public.post_payroll(current_setting('test.nov')::uuid)$$, 'P0001', 'KX004', 'A sealed month: KX004');
reset role;
select throws_ok($$update public.payroll_lines set net = 1$$, 'P0001', 'KX011', 'The lines are append-only: KX011');
select is((select count(*)::int from public.payroll_lines), 2, 'Two lines were posted, one per person');

select * from finish();
rollback;
