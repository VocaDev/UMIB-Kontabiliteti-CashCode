-- Kontix #229, part 1: the balance sheet, the income statement and the statement of changes in equity of
-- a year, with last year's figures, from year_balance_sheet, year_income_statement and year_equity_changes.
-- The figures below are worked out by hand from the entries, so a wrong sign or a lost entry shows.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- Fixture, as the migration owner. A is admin of Furra (books from 2025), O its owner (view only), B admin of Market.
insert into auth.users (id, email) values
  ('6a000000-0000-0000-0000-000000000001', 'a@year.kontix'),
  ('6a000000-0000-0000-0000-000000000002', 'b@year.kontix'),
  ('6a000000-0000-0000-0000-000000000003', 'o@year.kontix');

select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2025)::text, true);
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000002"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '6a000000-0000-0000-0000-000000000003', 'owner');

create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = p_code;
$$;
create function pg_temp.line(p_code text, p_debit text, p_credit text) returns jsonb language sql as $$
  select case when p_debit is not null then jsonb_build_object('account_id', pg_temp.acc(p_code), 'debit', p_debit)
              else jsonb_build_object('account_id', pg_temp.acc(p_code), 'credit', p_credit) end;
$$;
-- A sale's lines carry their VAT code: VAT without one is refused (#385)
create function pg_temp.vat(p_role text) returns jsonb language sql as $$
  select jsonb_build_object('vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', p_role);
$$;
-- A statement as text, one row per item: kind:code:amount/prior ('-' for no code).
create function pg_temp.sheet(p_fn text, p_company text, p_year int) returns text language plpgsql as $$
declare v text;
begin
  execute format('select string_agg(t.kind || '':'' || coalesce(t.code, ''-'') || '':'' || t.amount || ''/'' || t.prior_amount, '','' order by t.n)
                  from public.%I($1, $2) with ordinality t (kind, code, name_sq, name_en, amount, prior_amount, n)', p_fn)
    into v using current_setting(p_company)::uuid, p_year;
  return v;
end;
$$;
create function pg_temp.equity(p_company text, p_year int) returns text language sql as $$
  select string_agg(t.line || ':' || t.amount || '/' || t.prior_amount, ',' order by t.n)
  from public.year_equity_changes(current_setting(p_company)::uuid, p_year) with ordinality t (line, amount, prior_amount, n);
$$;
grant execute on function pg_temp.acc(text), pg_temp.line(text, text, text), pg_temp.sheet(text, text, int),
  pg_temp.equity(text, int) to authenticated;

-- 2025: the opening balances (bank 5000, receivables 1000, payables 500, capital 5500), a sale of 1000 + 18%,
-- rent 300, new capital 2000, a withdrawal of 400; result 700, closed into retained earnings on 31.12.
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000001"}', true);
select public.post_entry(current_setting('test.furra')::uuid, '2025-01-01', 'Gjendja fillestare', jsonb_build_array(
  pg_temp.line('2610', '5000.00', null), pg_temp.line('2410', '1000.00', null),
  pg_temp.line('4010', null, '500.00'), pg_temp.line('3010', null, '5500.00')), 'opening');
select public.post_entry(current_setting('test.furra')::uuid, '2025-03-10', 'Shitje', jsonb_build_array(
  pg_temp.line('2610', '1180.00', null), pg_temp.line('7010', null, '1000.00') || pg_temp.vat('base'), pg_temp.line('4720', null, '180.00') || pg_temp.vat('tax')));
select public.post_entry(current_setting('test.furra')::uuid, '2025-04-05', 'Qiraja', jsonb_build_array(
  pg_temp.line('6020', '300.00', null), pg_temp.line('2610', null, '300.00')));
select public.post_entry(current_setting('test.furra')::uuid, '2025-05-01', 'Kapital i ri', jsonb_build_array(
  pg_temp.line('2610', '2000.00', null), pg_temp.line('3010', null, '2000.00')));
select public.post_entry(current_setting('test.furra')::uuid, '2025-06-01', 'Tërheqje e pronarit', jsonb_build_array(
  pg_temp.line('3400', '400.00', null), pg_temp.line('2610', null, '400.00')));
select public.ledger_post_entry(current_setting('test.furra')::uuid, '2025-12-31', 'Mbyllja e vitit 2025', jsonb_build_array(
  pg_temp.line('7010', '1000.00', null), pg_temp.line('6020', null, '300.00'), pg_temp.line('3400', null, '700.00')), 'closing');
-- 2026, not closed: a sale of 500 + 18% on credit, electricity 120 not paid yet, a withdrawal of 100.
select public.post_entry(current_setting('test.furra')::uuid, '2026-02-10', 'Shitje me afat', jsonb_build_array(
  pg_temp.line('2410', '590.00', null), pg_temp.line('7020', null, '500.00') || pg_temp.vat('base'), pg_temp.line('4720', null, '90.00') || pg_temp.vat('tax')));
select public.post_entry(current_setting('test.furra')::uuid, '2026-03-10', 'Rryma', jsonb_build_array(
  pg_temp.line('6200', '120.00', null), pg_temp.line('4010', null, '120.00')));
select public.post_entry(current_setting('test.furra')::uuid, '2026-04-01', 'Tërheqje e pronarit', jsonb_build_array(
  pg_temp.line('3400', '100.00', null), pg_temp.line('2610', null, '100.00')));
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.year_balance_sheet(uuid, int)', 'execute')
  and has_function_privilege('authenticated', 'public.year_income_statement(uuid, int)', 'execute')
  and has_function_privilege('authenticated', 'public.year_equity_changes(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_balance_sheet(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_income_statement(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_equity_changes(uuid, int)', 'execute')
  and not has_function_privilege('anon', 'public.year_account_amounts(uuid, int)', 'execute'),
  'Signed-in users may read the statements; anon may not');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000002"}', true);
select throws_ok($$select * from public.year_balance_sheet(current_setting('test.furra')::uuid, 2026)$$,
  'P0001', 'KX006', 'B can''t read A''s balance sheet: KX006');
select throws_ok($$select * from public.year_income_statement(current_setting('test.furra')::uuid, 2026)$$,
  'P0001', 'KX006', 'nor A''s income statement');
select throws_ok($$select * from public.year_equity_changes(current_setting('test.furra')::uuid, 2026)$$,
  'P0001', 'KX006', 'nor A''s changes in equity');
select is((select count(*) from public.year_account_amounts(current_setting('test.furra')::uuid, 2026)), 0::bigint,
  'and the helper shows B none of A''s amounts (row security)');
select set_config('request.jwt.claims', '', true);
select throws_ok($$select * from public.year_balance_sheet(current_setting('test.furra')::uuid, 2026)$$,
  'P0001', 'KX006', 'Nobody signed in: KX006');

-- ---------------------------------------------------------------------------
-- A's statements for 2026, read by the owner (a member who only views)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000003"}', true);
select throws_ok($$select * from public.year_balance_sheet(current_setting('test.furra')::uuid, 1999)$$,
  'P0001', 'KX007', 'A year that can''t be one: KX007');
select throws_ok($$select * from public.year_equity_changes(current_setting('test.furra')::uuid, null)$$,
  'P0001', 'KX007', 'No year: KX007');

select is(pg_temp.sheet('year_balance_sheet', 'test.furra', 2026),
  'asset:2410:1590.00/1000.00,asset:2610:7380.00/7480.00,liability:4010:620.00/500.00,liability:4720:270.00/180.00,'
  || 'equity:3010:7500.00/7500.00,equity:3400:200.00/300.00,result:-:380.00/0.00',
  'Balance sheet at 31.12.2026 beside 31.12.2025: 2026''s result 380 not closed yet, 2025''s already in 3400');
select is(pg_temp.sheet('year_income_statement', 'test.furra', 2026),
  'revenue:7010:0.00/1000.00,revenue:7020:500.00/0.00,expense:6020:0.00/300.00,expense:6200:120.00/0.00,result:-:380.00/700.00',
  'Income statement 2026 beside 2025; the closing entry doesn''t wipe 2025''s revenue and rent');
select is(pg_temp.equity('test.furra', 2026),
  'opening:7800.00/5500.00,result:380.00/700.00,new_capital:0.00/2000.00,withdrawals:-100.00/-400.00,closing:8080.00/7800.00',
  'Changes in equity: 2025 opens at 5500 (the opening entry), adds 700 result and 2000 capital, takes 400 out; 2026 from 7800');

-- The statements agree with each other.
select is((select sum(case when kind = 'asset' then amount else -amount end) from public.year_balance_sheet(current_setting('test.furra')::uuid, 2026)),
  0.00::numeric, 'The balance sheet balances: assets = liabilities + equity + the result row (2026)');
select is((select sum(case when kind = 'asset' then prior_amount else -prior_amount end) from public.year_balance_sheet(current_setting('test.furra')::uuid, 2026)),
  0.00::numeric, 'and for 2025');
select is((select amount || '/' || prior_amount from public.year_equity_changes(current_setting('test.furra')::uuid, 2026) where line = 'closing'),
  (select sum(amount) || '/' || sum(prior_amount) from public.year_balance_sheet(current_setting('test.furra')::uuid, 2026) where kind in ('equity', 'result')),
  'The equity statement closes at the balance sheet''s equity plus its result row, both years');
select is((select sum(amount) filter (where line <> 'closing') || '/' || sum(prior_amount) filter (where line <> 'closing')
           from public.year_equity_changes(current_setting('test.furra')::uuid, 2026)),
  (select amount || '/' || prior_amount from public.year_equity_changes(current_setting('test.furra')::uuid, 2026) where line = 'closing'),
  'opening + result + new capital + withdrawals = closing, both years');
select is((select amount || '/' || prior_amount from public.year_income_statement(current_setting('test.furra')::uuid, 2026) where kind = 'result'),
  (select amount || '/' || prior_amount from public.year_equity_changes(current_setting('test.furra')::uuid, 2026) where line = 'result'),
  'The income statement''s result is the equity statement''s result');
select is((select sum(closing) || '/' || sum(opening + movement + closed) from public.year_account_amounts(current_setting('test.furra')::uuid, 2026)),
  '0.00/0.00', 'The trial balance at the end of 2026 balances, and opening + movement + closed adds up to it');

-- 2025 read on its own: last year (2024) has no books, so its figures are 0.
select is(pg_temp.sheet('year_income_statement', 'test.furra', 2025),
  'revenue:7010:1000.00/0.00,expense:6020:300.00/0.00,result:-:700.00/0.00', 'Income statement 2025, with nothing for 2024');
select is(pg_temp.equity('test.furra', 2025),
  'opening:5500.00/0.00,result:700.00/0.00,new_capital:2000.00/0.00,withdrawals:-400.00/0.00,closing:7800.00/0.00',
  'Changes in equity 2025: the opening entry is where the year starts, not new capital');
-- 2027 has no months yet: its balance sheet is the end of 2026 carried, beside 2026.
select is(pg_temp.sheet('year_balance_sheet', 'test.furra', 2027),
  'asset:2410:1590.00/1590.00,asset:2610:7380.00/7380.00,liability:4010:620.00/620.00,liability:4720:270.00/270.00,'
  || 'equity:3010:7500.00/7500.00,equity:3400:200.00/200.00,result:-:380.00/380.00',
  'A year with no months yet carries the last balances');

-- ---------------------------------------------------------------------------
-- An empty company still gets its statements
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000002"}', true);
select is(pg_temp.sheet('year_balance_sheet', 'test.market', 2026), 'result:-:0.00/0.00', 'B''s empty books: only the result row, at 0');
select is(pg_temp.sheet('year_income_statement', 'test.market', 2026), 'result:-:0.00/0.00', 'and the income statement''s result at 0');
select is(pg_temp.equity('test.market', 2026),
  'opening:0.00/0.00,result:0.00/0.00,new_capital:0.00/0.00,withdrawals:0.00/0.00,closing:0.00/0.00', 'and the five lines of equity at 0');

select * from finish();
rollback;
