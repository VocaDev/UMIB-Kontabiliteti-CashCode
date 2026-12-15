-- Kontix #216: Pajisjet. depreciation_schedule, depreciation_preview, post_depreciation and the assets' RLS.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

-- Fixture. A is admin of Furra, C its accountant, O its owner; B is admin of Market.
insert into auth.users (id, email) values
  ('9b000000-0000-0000-0000-00000000000a', 'a@assets.test'),
  ('9b000000-0000-0000-0000-00000000000b', 'b@assets.test'),
  ('9b000000-0000-0000-0000-00000000000c', 'c@assets.test'),
  ('9b000000-0000-0000-0000-00000000000d', 'o@assets.test');
select set_config('request.jwt.claims', '{"sub":"9b000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"9b000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '9b000000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '9b000000-0000-0000-0000-00000000000d', 'owner');
select set_config('test.dec', (select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 12)::text, true);
select set_config('test.nov', (select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 11)::text, true);
select set_config('test.market_dec', (select id from public.periods where company_id = current_setting('test.market')::uuid and year = 2026 and month = 12)::text, true);
select set_config('test.acc_' || a.code, a.id::text, true) from public.accounts a
where a.company_id = current_setting('test.furra')::uuid and a.code in ('1200', '1290', '2650', '6300', '6840');
select set_config('test.market_1200', (select id from public.accounts where company_id = current_setting('test.market')::uuid and code = '1200')::text, true);

create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9b000000-0000-0000-0000-0000000000' || p_letter)::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
create function pg_temp.month(p_cost numeric, p_years int, p_purchase date, p_year int, p_month int) returns text language sql as $$
  select concat_ws('/', monthly, this_month, accumulated) from public.depreciation_schedule(p_cost, p_years, p_purchase, p_year, p_month);
$$;
create function pg_temp.add(p_name text, p_date date, p_cost numeric, p_years int, p_expense text default '6300') returns void language sql as $$
  insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
  values (current_setting('test.furra')::uuid, p_name, p_date, p_cost, p_years, current_setting('test.acc_1200')::uuid,
          current_setting('test.acc_1290')::uuid, current_setting('test.acc_' || p_expense)::uuid);
$$;
grant execute on function pg_temp.add(text, date, numeric, int, text) to authenticated;

-- ---- The schedule ----
select is(pg_temp.month(1200, 5, '2026-10-19', 2026, 10), '20.00/0.00/0.00', '1 200.00 over 5 years: nothing in the month of the purchase');
select is(pg_temp.month(1200, 5, '2026-10-19', 2026, 11), '20.00/20.00/20.00', '20.00 from the month after');
select is(pg_temp.month(1200, 5, '2026-10-19', 2031, 10), '20.00/20.00/1200.00', 'the 60th month, October 2031, ends at the cost');
select is(pg_temp.month(1200, 5, '2026-10-19', 2031, 11), '20.00/0.00/1200.00', 'and nothing after it');
select is(pg_temp.month(1000, 3, '2024-01-10', 2026, 12), '27.77/27.77/971.95', '1 000.00 over 3 years: 27.77 a month, rounded down');
select is(pg_temp.month(1000, 3, '2024-01-10', 2027, 1), '27.77/28.05/1000.00', 'the last month takes the rest of the cents');
select is((select sum(s.this_month) from generate_series(1, 40) g
           cross join lateral public.depreciation_schedule(1000, 3, '2024-01-10', 2024 + (g / 12), g % 12 + 1) s),
  1000.00::numeric, 'The months add up to the cost exactly');
select is((select min(s.this_month)::text || '/' || sum(s.this_month) from generate_series(0, 70) g
           cross join lateral public.depreciation_schedule(0.50, 5, '2026-01-15', 2026 + (g / 12), g % 12 + 1) s),
  '0.00/0.50', 'A tiny cost never gives a negative month');

-- ---- Assets ----
set local role authenticated;
select pg_temp.as_user('0a');
select pg_temp.add('Mikser industrial', '2026-10-19', 1200, 5);
select pg_temp.add('Furra me dru', '2023-03-01', 18000, 10);
select pg_temp.add('Laptop', '2024-01-10', 1000, 3, '6840');
select pg_temp.add('Printer', '2026-12-05', 600, 3);
select is((select count(*)::int from public.fixed_assets), 4, 'The admin registers assets');
select throws_ok($$select pg_temp.add('X', '2026-12-01', 500, 3, '2650')$$, 'P0001', 'KX003',
  'An asset account (2650 Arka) as the expense: KX003');
select throws_ok($$insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
                   values (current_setting('test.furra')::uuid, 'X', '2026-12-01', 500, 3, current_setting('test.market_1200')::uuid,
                           current_setting('test.acc_1290')::uuid, current_setting('test.acc_6300')::uuid)$$,
  'P0001', 'KX003', 'Another company''s account: KX003');
select throws_ok($$insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
                   values (current_setting('test.furra')::uuid, 'X', '2026-12-01', 500, 3, current_setting('test.acc_2650')::uuid,
                           current_setting('test.acc_1290')::uuid, current_setting('test.acc_6300')::uuid)$$,
  'P0001', 'KX003', 'The cash account as the asset: KX003 (only class 1)');
select throws_ok($$insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
                   values (current_setting('test.furra')::uuid, 'X', '2026-12-01', 500, 3, current_setting('test.acc_1200')::uuid,
                           current_setting('test.acc_2650')::uuid, current_setting('test.acc_6300')::uuid)$$,
  'P0001', 'KX003', 'or as the accumulated depreciation');
select pg_temp.as_user('0d');
select throws_ok($$select pg_temp.add('X', '2026-12-01', 500, 3)$$, '42501', null, 'The owner can''t register one');
select is((select count(*)::int from public.fixed_assets), 4, 'but sees them');
select pg_temp.as_user('0b');
select is((select count(*)::int from public.fixed_assets), 0, 'Company B sees none of Furra''s assets');
select throws_ok($$select public.depreciation_preview(current_setting('test.dec')::uuid)$$, 'P0001', 'KX006', 'nor its depreciation');

-- ---- The month before posting ----
select pg_temp.as_user('0d');
select set_config('test.preview', public.depreciation_preview(current_setting('test.dec')::uuid)::text, true);
select is((select string_agg(a ->> 'name' || ':' || (a ->> 'this_month'), ',') from jsonb_array_elements(current_setting('test.preview')::jsonb -> 'assets') a),
  'Furra me dru:150.00,Laptop:27.77,Mikser industrial:20.00,Printer:0.00',
  'December: 150.00, 27.77 and 20.00; the printer bought in December starts in January');
select is(current_setting('test.preview')::jsonb ->> 'total', '197.77', 'The month''s total');
select is((select concat_ws('/', a ->> 'first_month', a ->> 'last_month', a ->> 'accumulated', a ->> 'left',
                            a ->> 'asset_account_id' = current_setting('test.acc_1200'))
           from jsonb_array_elements(current_setting('test.preview')::jsonb -> 'assets') a where a ->> 'name' = 'Mikser industrial'),
  '2026-11/2031-10/40.00/1160.00/t', 'The mixer: November 2026 to October 2031, 40.00 so far, 1 160.00 left, on 1200');

-- ---- Posting ----
select throws_ok($$select public.post_depreciation(current_setting('test.dec')::uuid)$$, 'P0001', 'KX006', 'The owner can''t post the month');
select pg_temp.as_user('0b');
select throws_ok($$select public.post_depreciation(current_setting('test.dec')::uuid)$$, 'P0001', 'KX006', 'nor company B');
select throws_ok($$select public.post_depreciation(current_setting('test.market_dec')::uuid)$$, 'P0001', 'KX007',
  'B''s own month has nothing to depreciate: KX007');
select pg_temp.as_user('0c');
select lives_ok($$select set_config('test.run', public.post_depreciation(current_setting('test.dec')::uuid)::text, true)$$,
  'The accountant posts December');
select is((select string_agg(a.code || ':' || l.debit || ':' || l.credit, ',' order by l.credit, a.code)
           from public.depreciation_runs r join public.journal_lines l on l.entry_id = r.entry_id join public.accounts a on a.id = l.account_id
           where r.id = current_setting('test.run')::uuid),
  '6300:170.00:0.00,6840:27.77:0.00,1290:0.00:197.77',
  'One entry: each expense account against the accumulated depreciation, no VAT line');
select is((select sum(l.debit) - sum(l.credit) from public.depreciation_runs r join public.journal_lines l on l.entry_id = r.entry_id
           where r.id = current_setting('test.run')::uuid), 0.00::numeric, 'It balances to the cent');
select is((select e.source || ' ' || e.entry_date from public.depreciation_runs r join public.journal_entries e on e.id = r.entry_id
           where r.id = current_setting('test.run')::uuid), 'depreciation 2026-12-31', 'Source depreciation, on the last day of the month');
select is((select l.amount from public.depreciation_lines l join public.fixed_assets f on f.id = l.asset_id where f.name = 'Mikser industrial'),
  20.00::numeric, 'The 1 200.00 mixer posted 20.00');
select is((select total from public.depreciation_runs where id = current_setting('test.run')::uuid), 197.77::numeric, 'The run keeps the month''s total');
select throws_ok($$select public.post_depreciation(current_setting('test.dec')::uuid)$$, 'P0001', 'KX010', 'A second post for December: KX010');

-- ---- After posting ----
select pg_temp.as_user('0a');
select pg_temp.add('Vitrina', '2025-06-20', 2400, 5);
select is((select string_agg(a ->> 'name' || ':' || (a ->> 'this_month'), ',') from jsonb_array_elements(public.depreciation_preview(current_setting('test.dec')::uuid) -> 'assets') a
           where a ->> 'name' in ('Mikser industrial', 'Vitrina')),
  'Vitrina:0.00,Mikser industrial:20.00', 'A posted month shows what was posted, not an asset added later');
select is(public.depreciation_preview(current_setting('test.dec')::uuid) ->> 'run_id', current_setting('test.run'), 'with the run''s id');
select throws_ok($$update public.fixed_assets set cost = 1500 where name = 'Mikser industrial'$$, 'P0001', 'KX010',
  'The cost of a depreciated asset can''t change: KX010');
select lives_ok($$update public.fixed_assets set name = 'Mikser 60 l' where name = 'Mikser industrial'$$, 'its name can');
select lives_ok($$update public.fixed_assets set cost = 650 where name = 'Printer'$$, 'and an asset with nothing posted changes freely');
select throws_ok($$update public.depreciation_lines set amount = 1 where run_id = current_setting('test.run')::uuid$$, '42501', null,
  'Nobody changes a posted line');
select ok(not has_table_privilege('authenticated', 'public.depreciation_runs', 'insert'), 'nor writes a run directly');

-- ---- Storno: the month and the assets open again ----
select set_config('test.entry', (select entry_id from public.depreciation_runs where id = current_setting('test.run')::uuid)::text, true);
select lives_ok($$select public.reverse_entry(current_setting('test.entry')::uuid, '2026-12-31', 'kosto e gabuar')$$, 'The December entry is reversed');
select ok(public.depreciation_preview(current_setting('test.dec')::uuid) ->> 'run_id' is null, 'December shows as not posted');
select is((select a ->> 'this_month' from jsonb_array_elements(public.depreciation_preview(current_setting('test.dec')::uuid) -> 'assets') a
           where a ->> 'name' = 'Vitrina'), '40.00', 'with the schedule''s amounts, also for the asset added later');
select lives_ok($$update public.fixed_assets set cost = 1500 where name = 'Mikser 60 l'$$, 'The wrong cost can be corrected');
select pg_temp.as_user('0c');
select lives_ok($$select set_config('test.run2', public.post_depreciation(current_setting('test.dec')::uuid)::text, true)$$, 'December is posted again');
select is((select total from public.depreciation_runs where id = current_setting('test.run2')::uuid), 242.77::numeric,
  'with the corrected cost: 150.00 + 27.77 + 25.00 + 40.00');
select is(public.depreciation_preview(current_setting('test.dec')::uuid) ->> 'run_id', current_setting('test.run2'), 'The month shows the new run, not the reversed one');
select is((select sum(l.credit - l.debit) from public.journal_lines l where l.account_id = current_setting('test.acc_1290')::uuid),
  242.77::numeric, 'and 1290 holds December once');
select throws_ok($$select public.post_depreciation(current_setting('test.dec')::uuid)$$, 'P0001', 'KX010', 'A third post: KX010');
select throws_ok($$update public.fixed_assets set cost = 1600 where name = 'Mikser 60 l'$$, 'P0001', 'KX010', 'and the asset is locked again');

-- ---- A sealed month ----
reset role;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'test' where id = current_setting('test.nov')::uuid;
set local role authenticated;
select pg_temp.as_user('0a');
select throws_ok($$select public.post_depreciation(current_setting('test.nov')::uuid)$$, 'P0001', 'KX004', 'A sealed month: KX004');
reset role;
select throws_ok($$update public.depreciation_lines set amount = 1$$, 'P0001', 'KX011', 'The lines are append-only: KX011');

select * from finish();
rollback;
