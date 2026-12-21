-- Kontix #229, part 1: the cash flow statement and the data for the notes of a year, with last year's
-- figures, from year_cash_flow and year_notes. The figures are worked out by hand from the entries.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

-- Fixture, as the migration owner. A is admin of Furra (books from 2025), B admin of Market (empty).
insert into auth.users (id, email) values
  ('6c000000-0000-0000-0000-000000000001', 'a@cash.kontix'),
  ('6c000000-0000-0000-0000-000000000002', 'b@cash.kontix');

select set_config('request.jwt.claims', '{"sub":"6c000000-0000-0000-0000-000000000001"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2025)::text, true);
select set_config('request.jwt.claims', '{"sub":"6c000000-0000-0000-0000-000000000002"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);

create function pg_temp.line(p_code text, p_debit text, p_credit text) returns jsonb language sql as $$
  select jsonb_build_object('account_id', (select a.id from public.accounts a
           where a.company_id = current_setting('test.furra')::uuid and a.code = p_code))
         || case when p_debit is not null then jsonb_build_object('debit', p_debit) else jsonb_build_object('credit', p_credit) end;
$$;
-- A sale's lines carry their VAT code: VAT without one is refused (#385)
create function pg_temp.vat(p_role text) returns jsonb language sql as $$
  select jsonb_build_object('vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', p_role);
$$;
create function pg_temp.post(p_date date, p_text text, p_lines jsonb, p_source text default 'manual') returns uuid language sql as $$
  select public.ledger_post_entry(current_setting('test.furra')::uuid, p_date, p_text, p_lines, p_source);
$$;
-- The cash flow as text: kind:code:amount/prior, '-' for no code.
create function pg_temp.flow(p_company text, p_year int) returns text language sql as $$
  select string_agg(t.kind || ':' || coalesce(t.code, '-') || ':' || t.amount || '/' || t.prior_amount, ',' order by t.n)
  from public.year_cash_flow(current_setting(p_company)::uuid, p_year) with ordinality t (kind, code, name_sq, name_en, amount, prior_amount, n);
$$;
create function pg_temp.notes(p_year int) returns text language sql as $$
  select string_agg(t.section || ':' || t.code || ':' || t.opening || '/' || t.movement || '/' || t.closing || '/' || t.prior_closing, ',' order by t.n)
  from public.year_notes(current_setting('test.furra')::uuid, p_year)
       with ordinality t (section, key, code, name_sq, name_en, opening, movement, closing, prior_closing, n)
  where t.section <> 'policy';
$$;
grant execute on function pg_temp.flow(text, int), pg_temp.notes(int) to authenticated;

-- 2025. Money: bank 5000 to start, then operating (a sale 1180, the opening receivable collected 1000,
-- a supplier paid 300, rent 150 from Arka), investing (equipment 2400), financing (a loan 3000, a
-- withdrawal 400). No money: a transfer bank → Arka 200, a bill on credit 120, depreciation 240, the close.
select set_config('request.jwt.claims', '{"sub":"6c000000-0000-0000-0000-000000000001"}', true);
select pg_temp.post('2025-01-01', 'Gjendja fillestare', jsonb_build_array(pg_temp.line('2610', '5000.00', null),
  pg_temp.line('2410', '1000.00', null), pg_temp.line('4010', null, '500.00'), pg_temp.line('3010', null, '5500.00')), 'opening');
select pg_temp.post('2025-03-10', 'Shitje', jsonb_build_array(pg_temp.line('2610', '1180.00', null),
  pg_temp.line('7010', null, '1000.00') || pg_temp.vat('base'), pg_temp.line('4720', null, '180.00') || pg_temp.vat('tax')));
select pg_temp.post('2025-03-20', 'Arkëtim', jsonb_build_array(pg_temp.line('2610', '1000.00', null), pg_temp.line('2410', null, '1000.00')));
select pg_temp.post('2025-04-01', 'Pajisje', jsonb_build_array(pg_temp.line('1200', '2400.00', null), pg_temp.line('2610', null, '2400.00')));
select pg_temp.post('2025-05-01', 'Kredi', jsonb_build_array(pg_temp.line('2610', '3000.00', null), pg_temp.line('4610', null, '3000.00')));
select pg_temp.post('2025-05-02', 'Banka → Arka', jsonb_build_array(pg_temp.line('2650', '200.00', null), pg_temp.line('2610', null, '200.00')));
select pg_temp.post('2025-05-10', 'Qiraja', jsonb_build_array(pg_temp.line('6020', '150.00', null), pg_temp.line('2650', null, '150.00')));
select pg_temp.post('2025-06-01', 'Tërheqje', jsonb_build_array(pg_temp.line('3400', '400.00', null), pg_temp.line('2610', null, '400.00')));
select pg_temp.post('2025-07-01', 'Rryma', jsonb_build_array(pg_temp.line('6200', '120.00', null), pg_temp.line('4010', null, '120.00')));
select pg_temp.post('2025-07-15', 'Pagesë furnitorit', jsonb_build_array(pg_temp.line('4010', '300.00', null), pg_temp.line('2610', null, '300.00')));
select pg_temp.post('2025-12-31', 'Amortizimi', jsonb_build_array(pg_temp.line('6300', '240.00', null), pg_temp.line('1290', null, '240.00')), 'depreciation');
select pg_temp.post('2025-12-31', 'Mbyllja e vitit 2025', jsonb_build_array(pg_temp.line('7010', '1000.00', null),
  pg_temp.line('6020', null, '150.00'), pg_temp.line('6200', null, '120.00'), pg_temp.line('6300', null, '240.00'),
  pg_temp.line('3400', null, '490.00')), 'closing');
-- 2026: VAT paid 180, a sale 590, a loan repaid 1000, capital 500 into Arka, a vehicle 1500.
select pg_temp.post('2026-01-20', 'TVSH', jsonb_build_array(pg_temp.line('4720', '180.00', null), pg_temp.line('2610', null, '180.00')));
select pg_temp.post('2026-02-10', 'Shitje', jsonb_build_array(pg_temp.line('2610', '590.00', null),
  pg_temp.line('7020', null, '500.00') || pg_temp.vat('base'), pg_temp.line('4720', null, '90.00') || pg_temp.vat('tax')));
select pg_temp.post('2026-03-01', 'Kësti i kredisë', jsonb_build_array(pg_temp.line('4610', '1000.00', null), pg_temp.line('2610', null, '1000.00')));
select pg_temp.post('2026-04-01', 'Kapital', jsonb_build_array(pg_temp.line('2650', '500.00', null), pg_temp.line('3010', null, '500.00')));
select pg_temp.post('2026-05-01', 'Automjet', jsonb_build_array(pg_temp.line('1210', '1500.00', null), pg_temp.line('2610', null, '1500.00')));
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.year_cash_flow(uuid, int)', 'execute')
  and has_function_privilege('authenticated', 'public.year_notes(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_cash_flow(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_notes(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_cash_movements(uuid, int)', 'execute'),
  'Signed-in users may read the cash flow and the notes; anon may not');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"6c000000-0000-0000-0000-000000000002"}', true);
select throws_ok($$select * from public.year_cash_flow(current_setting('test.furra')::uuid, 2026)$$,
  'P0001', 'KX006', 'B can''t read A''s cash flow: KX006');
select throws_ok($$select * from public.year_notes(current_setting('test.furra')::uuid, 2026)$$,
  'P0001', 'KX006', 'nor A''s notes');
select is((select count(*) from public.year_cash_movements(current_setting('test.furra')::uuid, 2025)), 0::bigint,
  'and the helper shows B none of A''s movements (row security)');
select is(pg_temp.flow('test.market', 2026), 'opening:-:0.00/0.00,closing:-:0.00/0.00', 'B''s empty books: no money at the start or the end');

-- ---------------------------------------------------------------------------
-- A's cash flow
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"6c000000-0000-0000-0000-000000000001"}', true);
select throws_ok($$select * from public.year_cash_flow(current_setting('test.furra')::uuid, 2101)$$,
  'P0001', 'KX007', 'A year that can''t be one: KX007');
select is(pg_temp.flow('test.furra', 2026),
  'opening:-:6930.00/5000.00,'
  || 'operating:2410:0.00/1000.00,operating:4010:0.00/-300.00,operating:4720:-90.00/180.00,operating:6020:0.00/-150.00,'
  || 'operating:7010:0.00/1000.00,operating:7020:500.00/0.00,'
  || 'investing:1200:0.00/-2400.00,investing:1210:-1500.00/0.00,'
  || 'financing:3010:500.00/0.00,financing:3400:0.00/-400.00,financing:4610:-1000.00/3000.00,'
  || 'closing:-:5340.00/6930.00',
  'Cash flow 2026 beside 2025, by the other account: the transfer, the bill on credit, depreciation and the close count nothing');
select is((select amount || '/' || prior_amount from public.year_cash_flow(current_setting('test.furra')::uuid, 2026) where kind = 'closing'),
  (select sum(amount) || '/' || sum(prior_amount) from public.year_balance_sheet(current_setting('test.furra')::uuid, 2026)
   where kind = 'asset' and code in ('2610', '2650')),
  'The cash flow closes at bank plus cash on the balance sheet, both years');
select is((select sum(amount) filter (where kind <> 'closing') || '/' || sum(prior_amount) filter (where kind <> 'closing')
           from public.year_cash_flow(current_setting('test.furra')::uuid, 2026)),
  (select amount || '/' || prior_amount from public.year_cash_flow(current_setting('test.furra')::uuid, 2026) where kind = 'closing'),
  'opening + operating + investing + financing = closing, both years');
select is(pg_temp.flow('test.furra', 2025),
  'opening:-:5000.00/0.00,operating:2410:1000.00/0.00,operating:4010:-300.00/0.00,operating:4720:180.00/0.00,'
  || 'operating:6020:-150.00/0.00,operating:7010:1000.00/0.00,investing:1200:-2400.00/0.00,financing:3400:-400.00/0.00,'
  || 'financing:4610:3000.00/0.00,closing:-:6930.00/0.00',
  'Cash flow 2025: the opening entry''s bank is where the year starts, not a flow');

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------
select is((select string_agg(key, ',' order by n) from public.year_notes(current_setting('test.furra')::uuid, 2026)
           with ordinality t (section, key, code, name_sq, name_en, opening, movement, closing, prior_closing, n)
           where section = 'policy'),
  'notes.policy.basis,notes.policy.currency,notes.policy.revenue,notes.policy.fixed_assets,notes.policy.inventory,'
  || 'notes.policy.receivables,notes.policy.vat',
  'The policies are keys for the screen to translate, in order');
select is(pg_temp.notes(2026),
  'fixed_assets:1200:2400.00/0.00/2400.00/2400.00,fixed_assets:1210:0.00/1500.00/1500.00/0.00,'
  || 'fixed_assets:1290:-240.00/0.00/-240.00/-240.00,payables:4010:320.00/0.00/320.00/320.00',
  'Notes 2026: fixed assets with the depreciation, payables 320; receivables collected in full are left out');
select is(pg_temp.notes(2025),
  'fixed_assets:1200:0.00/2400.00/2400.00/0.00,fixed_assets:1290:0.00/-240.00/-240.00/0.00,'
  || 'receivables:2410:1000.00/-1000.00/0.00/0.00,payables:4010:500.00/-180.00/320.00/0.00',
  'Notes 2025: the opening balances, the year''s movement and the end');

select * from finish();
rollback;
