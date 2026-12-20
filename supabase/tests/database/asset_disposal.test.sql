-- Kontix #233: dispose_asset, the vehicles' own accumulated depreciation, and what a disposal does to the list,
-- to the next months and to the close checklist. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

-- Fixture. A is admin of Furra, C its accountant, O its owner; B is admin of Market.
insert into auth.users (id, email) values
  ('9c000000-0000-0000-0000-00000000000a', 'a@disposal.test'),
  ('9c000000-0000-0000-0000-00000000000b', 'b@disposal.test'),
  ('9c000000-0000-0000-0000-00000000000c', 'c@disposal.test'),
  ('9c000000-0000-0000-0000-00000000000d', 'o@disposal.test');
create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9c000000-0000-0000-0000-0000000000' || p_letter)::text, true);
$$;
select pg_temp.as_user('0b');
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select pg_temp.as_user('0a');
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '9c000000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '9c000000-0000-0000-0000-00000000000d', 'owner');
insert into public.periods (company_id, year, month) select current_setting('test.furra')::uuid, 2027, m from generate_series(1, 12) m
on conflict do nothing;

create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_code;
$$;
create function pg_temp.period(p_year int, p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting('test.furra')::uuid and year = p_year and month = p_month;
$$;
create function pg_temp.add(p_name text, p_date date, p_cost numeric, p_years int, p_asset text default '1200', p_accum text default '1290') returns void language sql as $$
  insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
  values (current_setting('test.furra')::uuid, p_name, p_date, p_cost, p_years, pg_temp.acc(p_asset), pg_temp.acc(p_accum), pg_temp.acc('6300'));
$$;
create function pg_temp.asset(p_name text) returns uuid language sql as $$ select id from public.fixed_assets where name = p_name; $$;
create function pg_temp.sell(p_name text, p_date date, p_proceeds numeric, p_account text default null) returns uuid language sql as $$
  select public.dispose_asset(pg_temp.asset(p_name), p_date, p_proceeds, pg_temp.acc(p_account));
$$;
-- The entry of the last disposal of an asset: code:debit:credit, the debits first.
create function pg_temp.entry(p_name text) returns text language sql as $$
  select string_agg(a.code || ':' || l.debit || ':' || l.credit, ',' order by l.credit > 0, a.code)
  from public.journal_lines l join public.accounts a on a.id = l.account_id
  where l.entry_id = (select d.entry_id from public.asset_disposals d join public.fixed_assets f on f.id = d.asset_id
                      where f.name = p_name
                        and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id));
$$;
create function pg_temp.listed(p_year int, p_month int) returns text language sql as $$
  select string_agg(a ->> 'name' || ':' || (a ->> 'this_month') || coalesce(':' || (a ->> 'disposed_on'), ''), ',')
  from jsonb_array_elements(public.depreciation_preview(pg_temp.period(p_year, p_month)) -> 'assets') a;
$$;
create function pg_temp.balance(p_code text) returns numeric language sql as $$
  select coalesce(sum(debit - credit), 0) from public.journal_lines where account_id = pg_temp.acc(p_code);
$$;

-- ---- The vehicles' account ----
select is((select string_agg(name_sq || '/' || type, ',') from public.accounts where company_id = current_setting('test.furra')::uuid and code = '1291'),
  'Amortizimi i akumuluar i automjeteve/asset', 'A new company has 1291 for its vehicles, next to 1290');
select is((select count(*)::int from public.accounts v where v.code = '1210'
           and not exists (select 1 from public.accounts x where x.company_id = v.company_id and x.code = '1291')), 0,
  'and so has every company with a vehicles account');
select set_config('test.market_cash', (select id from public.accounts where company_id = current_setting('test.market')::uuid and code = '2650')::text, true);

set local role authenticated;
select pg_temp.as_user('0a');
-- 1 200.00 over 5 years is 20.00 a month, from January 2026.
select pg_temp.add('Mikser', '2025-12-10', 1200, 5);
select pg_temp.add('Vetura', '2025-12-10', 6000, 5, '1210', '1291');

create function pg_temp.book_value(p_month int) returns text language sql as $$
  select a ->> 'book_value' from jsonb_array_elements(public.depreciation_preview(pg_temp.period(2026, p_month)) -> 'assets') a where a ->> 'name' = 'Mikser';
$$;

-- ---- Refused ----
select throws_ok($$select pg_temp.sell('Mikser', '2026-03-15', 500)$$, 'P0001', 'KX027',
  'January and February aren''t posted: KX027');
select lives_ok($$select public.post_depreciation(pg_temp.period(2026, m)) from generate_series(1, 12) m$$, 'The twelve months of 2026 are posted');
select is(pg_temp.balance('1291') || '/' || pg_temp.balance('1290'), '-1200.00/-240.00', 'The vehicle''s on 1291, the mixer''s on 1290');
select is(pg_temp.book_value(10) || '/' || pg_temp.book_value(12), '1000.00/960.00', 'October''s book value leaves out the later months');
select throws_ok($$select pg_temp.sell('Mikser', '2026-10-15', 500)$$, 'P0001', 'KX028', 'November and December are posted: KX028');
select throws_ok($$select pg_temp.sell('Mikser', '2025-12-09', 500)$$, 'P0001', 'KX007', 'Before the purchase: KX007');
select throws_ok($$select pg_temp.sell('Mikser', '2025-12-20', 500)$$, 'P0001', 'KX007', 'Before the books of Kontix: KX007');
select throws_ok($$select pg_temp.sell('Mikser', '2026-12-31', -1)$$, 'P0001', 'KX007', 'A negative price: KX007');
select throws_ok($$select pg_temp.sell('Mikser', '2026-12-31', 10.005)$$, 'P0001', 'KX007', 'Half a cent: KX007');
select throws_ok($$select pg_temp.sell('Mikser', '2026-12-31', null)$$, 'P0001', 'KX007', 'No price: KX007');
select throws_ok($$select pg_temp.sell('Mikser', null, 500)$$, 'P0001', 'KX007', 'No date: KX007');
select throws_ok($$select pg_temp.sell('Mikser', '2026-12-31', 500, '2100')$$, 'P0001', 'KX003', 'The stock account isn''t where money goes: KX003');
select throws_ok($$select public.dispose_asset(pg_temp.asset('Mikser'), '2026-12-31', 500, current_setting('test.market_cash')::uuid)$$,
  'P0001', 'KX003', 'nor another company''s cash: KX003');
select pg_temp.as_user('0d');
select throws_ok($$select pg_temp.sell('Mikser', '2026-12-31', 500)$$, 'P0001', 'KX006', 'The owner can''t dispose of an asset');
select set_config('test.mikser', pg_temp.asset('Mikser')::text, true);
select pg_temp.as_user('0b');
select throws_ok($$select public.dispose_asset(current_setting('test.mikser')::uuid, '2026-12-31', 500)$$, 'P0001', 'KX006', 'nor company B');
select is((select count(*)::int from public.asset_disposals), 0, 'Nothing was written');

-- ---- The issue's case: 1 200.00, 12 × 20.00, sold for 1 100.00 ----
select pg_temp.as_user('0c');
select lives_ok($$select pg_temp.sell('Mikser', '2026-12-31', 1100)$$, 'The accountant sells the mixer');
select is(pg_temp.entry('Mikser'), '1290:240.00:0.00,2430:1100.00:0.00,1200:0.00:1200.00,7090:0.00:140.00',
  'The cost and the 240.00 leave the books; the gain is 140.00');
select is((select concat_ws('/', d.accumulated, d.proceeds, d.result, d.last_month, e.source, e.entry_date, e.description, d.disposed_by)
           from public.asset_disposals d join public.journal_entries e on e.id = d.entry_id),
  '240.00/1100.00/140.00/2026-12-01/depreciation/2026-12-31/Shitja e pajisjes · Mikser/9c000000-0000-0000-0000-00000000000c', 'and the disposal keeps it');
select is((select sum(debit) - sum(credit) from public.journal_lines), 0.00::numeric, 'The books balance');
select is(pg_temp.balance('1200') + pg_temp.balance('1290'), -1200.00::numeric, 'Nothing of the mixer is left on 1200 and 1290 (its purchase isn''t booked here)');
select throws_ok($$select pg_temp.sell('Mikser', '2026-12-31', 1100)$$, 'P0001', 'KX010', 'A second disposal: KX010');

-- ---- The list ----
select is(pg_temp.listed(2026, 12), 'Mikser:20.00:2026-12-31,Vetura:100.00', 'December keeps the posted 20.00 and says the mixer is gone');
select is(pg_temp.listed(2027, 1), 'Vetura:100.00', 'From January it is off the list');
select is(public.depreciation_preview(pg_temp.period(2027, 1)) ->> 'total', '100.00', 'and out of the month''s total');
select throws_ok($$update public.fixed_assets set cost = 1300 where name = 'Mikser'$$, 'P0001', 'KX010', 'Its cost can''t change any more');
select lives_ok($$update public.fixed_assets set name = 'Mikser (i shitur)' where name = 'Mikser'$$, 'its name can');
select lives_ok($$update public.fixed_assets set name = 'Mikser' where name = 'Mikser (i shitur)'$$, 'and back');

-- ---- A sale in a month whose depreciation isn't posted, into the bank, at a loss ----
select lives_ok($$select public.post_depreciation(pg_temp.period(2027, 1))$$, 'January 2027 posts the car alone');
select lives_ok($$select pg_temp.sell('Vetura', '2027-02-10', 4000, '2610')$$, 'The car is sold in February, before its depreciation');
select is(pg_temp.entry('Vetura'), '1291:1300.00:0.00,2610:4000.00:0.00,6840:700.00:0.00,1210:0.00:6000.00',
  '13 months off 1291, the money in the bank, a loss of 700.00');
select is(pg_temp.listed(2027, 2), 'Vetura:0.00:2027-02-10', 'February has no depreciation for it');
select throws_ok($$select public.post_depreciation(pg_temp.period(2027, 2))$$, 'P0001', 'KX007', 'so there is nothing to post');
select is(pg_temp.listed(2027, 3), null, 'and March has no asset');

-- ---- Scrapped, and sold for what is left ----
select pg_temp.add('Laptop', '2027-01-05', 360, 3);
select pg_temp.add('Printer', '2027-03-05', 300, 3);
select lives_ok($$select pg_temp.sell('Printer', '2027-03-20', 300)$$, 'Sold in the month it was bought, for its cost');
select is(pg_temp.entry('Printer'), '2430:300.00:0.00,1200:0.00:300.00', 'no depreciation, no gain, no loss');
select lives_ok($$select public.post_depreciation(pg_temp.period(2027, 2))$$, 'February posts the laptop');
select pg_temp.sell('Laptop', '2027-02-28', 0);
select is(pg_temp.entry('Laptop'), '1290:10.00:0.00,6840:350.00:0.00,1200:0.00:360.00', 'Scrapped: what was left is the loss');

-- ---- Storno: the asset is back, and can be sold again ----
select lives_ok($$select public.reverse_entry((select d.entry_id from public.asset_disposals d where d.asset_id = pg_temp.asset('Mikser')), '2026-12-31', 'çmim i gabuar')$$,
  'The sale of the mixer is reversed');
select is(pg_temp.listed(2026, 12), 'Mikser:20.00,Vetura:100.00:2027-02-10,Laptop:0.00:2027-02-28,Printer:0.00:2027-03-20', 'The mixer is on the list again, the others until their own disposal');
select lives_ok($$select pg_temp.sell('Mikser', '2026-12-31', 1000)$$, 'and is sold again, for 1 000.00');
select is(pg_temp.entry('Mikser'), '1290:240.00:0.00,2430:1000.00:0.00,1200:0.00:1200.00,7090:0.00:40.00', 'with the new gain');

-- ---- The close checklist and a sealed month ----
reset role;
select is((select string_agg(public.month_depreciation(pg_temp.period(2027, m)), ',' order by m) from generate_series(1, 4) m),
  'posted,posted,none,none', 'After the disposals no month waits for depreciation');
-- Bought in December 2025, so 15 months of 10.00 by 31 March 2027.
insert into public.fixed_assets (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
values (current_setting('test.furra')::uuid, 'Frigorifer', '2025-12-01', 600, 5, pg_temp.acc('1200'), pg_temp.acc('1290'), pg_temp.acc('6300'));
set local role authenticated;
select pg_temp.as_user('0a');
select public.post_entry(current_setting('test.furra')::uuid, '2027-03-31', 'Gjendja fillestare',
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.acc('1200'), 'debit', '600.00'),
                    jsonb_build_object('account_id', pg_temp.acc('1290'), 'credit', '150.00'),
                    jsonb_build_object('account_id', pg_temp.acc('3400'), 'credit', '450.00')), 'opening');
select pg_temp.sell('Frigorifer', '2027-04-10', 450);
select is(pg_temp.entry('Frigorifer'), '1290:150.00:0.00,2430:450.00:0.00,1200:0.00:600.00',
  'The 15 months before the opening balances of 31 March come from the schedule');
reset role;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'test' where id = pg_temp.period(2027, 5);
set local role authenticated;
select pg_temp.add('Vitrina', '2027-05-02', 500, 5);
select throws_ok($$select pg_temp.sell('Vitrina', '2027-05-20', 400)$$, 'P0001', 'KX004', 'A sealed month: KX004');

-- Registered after a month was sealed: that month isn't in the books, so the sale and the screen don't count it.
select public.post_depreciation(pg_temp.period(2027, 6));
select is((select string_agg(a ->> 'name' || ':' || (a ->> 'left') || ':' || (a ->> 'book_value'), ',')
           from jsonb_array_elements(public.depreciation_preview(pg_temp.period(2027, 6)) -> 'assets') a), 'Vitrina:491.67:491.67',
  'A month that is posted: the plan and the books agree');
select pg_temp.add('Banaku', '2027-04-02', 600, 5);
select is((select a ->> 'left' || ':' || (a ->> 'book_value') from jsonb_array_elements(public.depreciation_preview(pg_temp.period(2027, 6)) -> 'assets') a
           where a ->> 'name' = 'Banaku'), '580.00:600.00', 'May and June went without the counter: the books still hold its whole cost');
select pg_temp.sell('Vitrina', '2027-06-30', 491.67);
select is(pg_temp.entry('Vitrina'), '1290:8.33:0.00,2430:491.67:0.00,1200:0.00:500.00', 'A sale for the book value has no gain and no loss');

-- The Storno of June takes the 8.33 off the books again.
select public.reverse_entry((select entry_id from public.depreciation_runs where period_id = pg_temp.period(2027, 6)), '2027-06-30', 'gabim');
select is((select b.accumulated from public.fixed_assets f cross join lateral public.asset_booked(f, '2027-06-01') b where f.name = 'Vitrina'),
  0.00::numeric, 'A month whose depreciation was reversed is not in the books');

-- ---- Rights ----
reset role;
select throws_ok($$delete from public.asset_disposals$$, 'P0001', 'KX011', 'The disposals are append-only: KX011');
select ok(not has_table_privilege('authenticated', 'public.asset_disposals', 'insert, update, delete')
  and not has_function_privilege('anon', 'public.dispose_asset(uuid, date, numeric, uuid)', 'execute'), 'Only the function writes one');

select * from finish();
rollback;
