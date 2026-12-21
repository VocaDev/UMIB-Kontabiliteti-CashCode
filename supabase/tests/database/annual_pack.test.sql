-- Kontix #238: the annual pack as PDF. request_export_pdf takes the kind annual_pack for a year's December,
-- the pack of a closed year is made once, and annual_pack_pdf_data gives the worker the same figures as the
-- five statements, which are Raportet's figures to the cent.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

select ok(not has_function_privilege('anon', 'public.annual_pack_pdf_data(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.annual_pack_pdf_data(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.annual_pack_pdf_data(uuid)', 'execute')
  and has_function_privilege('kontix_worker', 'public.annual_pack_pdf_data(uuid)', 'execute'),
  'Only the worker reads a pack to print');
select ok(not has_function_privilege('authenticated', 'public.annual_pack_figures(uuid, int)', 'execute')
  and not has_function_privilege('kontix_worker', 'public.annual_pack_figures(uuid, int)', 'execute'),
  'and nobody calls the figures behind it');
select ok(not pg_has_role('authenticated', 'ledger_owner', 'member') and not pg_has_role('kontix_worker', 'ledger_owner', 'member'),
  'No signed-in user and no worker can become the role the statements accept without a membership');

-- Fixture. A is the admin of Furra (books from 2025), O its owner (CEO); B is the admin of Market.
insert into auth.users (id, email) values
  ('9d000000-0000-0000-0000-00000000000a', 'a@pack.test'),
  ('9d000000-0000-0000-0000-00000000000b', 'b@pack.test'),
  ('9d000000-0000-0000-0000-00000000000c', 'o@pack.test');
create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9d000000-0000-0000-0000-0000000000' || p_letter)::text, true);
$$;
create function pg_temp.line(p_code text, p_debit text, p_credit text) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('debit', p_debit, 'credit', p_credit, 'account_id',
    (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_code)));
$$;
create function pg_temp.month(p_company text, p_year int, p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting(p_company)::uuid and year = p_year and month = p_month;
$$;
create function pg_temp.pack(p_company text, p_year int) returns text language sql as $$
  select public.request_export_pdf(current_setting('test.furra')::uuid, 'annual_pack', pg_temp.month(p_company, p_year, 12))::text;
$$;
grant execute on function pg_temp.as_user(text), pg_temp.line(text, text, text), pg_temp.month(text, int, int),
  pg_temp.pack(text, int) to authenticated;

set local role authenticated;
select pg_temp.as_user('0b');
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2025)::text, true);
select set_config('test.market_dec', pg_temp.month('test.market', 2025, 12)::text, true);
select pg_temp.as_user('0a');
select set_config('test.furra', public.create_company('Furra Dardania', '810000238', null, false, null, 2025)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '9d000000-0000-0000-0000-00000000000c', 'owner');
set local role authenticated;
-- 2025: opening balances, a sale of 1,000.00, rent 300.00, equipment 600.00 and a withdrawal of 100.00.
select public.post_entry(current_setting('test.furra')::uuid, '2025-01-01', 'Gjendja fillestare',
  jsonb_build_array(pg_temp.line('2610', '5000.00', null), pg_temp.line('3010', null, '5000.00')), 'opening');
select public.post_entry(current_setting('test.furra')::uuid, '2025-03-10', 'Shitje',
  jsonb_build_array(pg_temp.line('2610', '1000.10', null), pg_temp.line('7010', null, '1000.10')));
select public.post_entry(current_setting('test.furra')::uuid, '2025-12-05', 'Qiraja',
  jsonb_build_array(pg_temp.line('6020', '300.05', null), pg_temp.line('2610', null, '300.05')));
select public.post_entry(current_setting('test.furra')::uuid, '2025-12-10', 'Tërheqje',
  jsonb_build_array(pg_temp.line('3400', '100.00', null), pg_temp.line('2650', null, '100.00')));

-- ---- Who may ask, and for what ----
select throws_ok($$select pg_temp.pack('test.furra', 2024)$$, 'P0001', 'KX006', 'A year that isn''t in the books: KX006');
select throws_ok($$select public.request_export_pdf(current_setting('test.furra')::uuid, 'annual_pack', pg_temp.month('test.furra', 2025, 11))$$,
  'P0001', 'KX006', 'The pack belongs to a year, so its target is December: November is KX006');
select throws_ok($$select public.request_export_pdf(current_setting('test.furra')::uuid, 'annual_pack', current_setting('test.market_dec')::uuid)$$,
  'P0001', 'KX006', 'Another company''s December: KX006');
select pg_temp.as_user('0b');
select throws_ok(format('select public.request_export_pdf(%L::uuid, %L, %L::uuid)', current_setting('test.furra'), 'annual_pack',
  current_setting('test.market_dec')), 'P0001', 'KX006', 'A stranger can''t ask for Furra''s pack');

-- ---- A draft, while the year is open ----
select pg_temp.as_user('0c');
select set_config('test.draft', pg_temp.pack('test.furra', 2025), true);
select is((select concat_ws('|', type, export_kind, status, is_final) from public.jobs where id = current_setting('test.draft')::uuid),
  'export_pdf|annual_pack|queued|f', 'The owner (CEO) asks too. Before the close the pack is a draft');
select is(pg_temp.pack('test.furra', 2025), current_setting('test.draft'), 'A double click makes one PDF');
reset role;
select throws_ok($$select public.annual_pack_pdf_data(current_setting('test.draft')::uuid)$$, 'P0001', 'KX006', 'A job that isn''t running prints nothing');
update public.jobs set status = 'running' where id = current_setting('test.draft')::uuid;
select throws_ok($$select public.export_pdf_data(current_setting('test.draft')::uuid)$$, 'P0001', 'KX006',
  'and export_pdf_data knows nothing of a pack');
select set_config('test.data', public.annual_pack_pdf_data(current_setting('test.draft')::uuid)::text, true);
select is((select concat_ws('|', d ->> 'kind', d -> 'company' ->> 'name', d -> 'company' ->> 'nui', d ->> 'year', coalesce(d ->> 'closed_on', 'open'))
           from (select current_setting('test.data')::jsonb as d) x),
  'annual_pack|Furra Dardania|810000238|2025|open', 'The worker gets the company, the year and that it is still open');
reset role;

-- ---- The figures: the statements the screen reads, and Raportet's (src/modules/ledger/figures.ts) ----
create function pg_temp.sheet(p_key text) returns text language sql as $$
  select string_agg(concat_ws(':', r ->> 'kind', r ->> 'code', r ->> 'amount', r ->> 'prior'), ',' order by n)
  from jsonb_array_elements(current_setting('test.data')::jsonb -> p_key) with ordinality x (r, n);
$$;
create function pg_temp.screen(p_fn text, p_year int) returns text language plpgsql as $$
declare v text;
begin
  execute format('select string_agg(concat_ws('':'', kind, code, amount::text, prior_amount::text), '','' order by n)
                  from public.%I($1, $2) with ordinality t (kind, code, name_sq, name_en, amount, prior_amount, n)', p_fn)
    into v using current_setting('test.furra')::uuid, p_year;
  return v;
end;
$$;
grant execute on function pg_temp.sheet(text), pg_temp.screen(text, int) to authenticated;
set local role authenticated;
select pg_temp.as_user('0a');
select is(pg_temp.sheet('balance'), pg_temp.screen('year_balance_sheet', 2025), 'The balance sheet is the screen''s');
select is(pg_temp.sheet('income'), pg_temp.screen('year_income_statement', 2025), 'and the income statement');
select is(pg_temp.sheet('cash'), pg_temp.screen('year_cash_flow', 2025), 'and the cash flow');
select is(pg_temp.sheet('equity'), 'opening:5000.00:0.00,result:700.05:0.00,new_capital:0.00:0.00,withdrawals:-100.00:0.00,closing:5600.05:0.00',
  'and the changes in equity');
select is((select count(*)::int from jsonb_array_elements(current_setting('test.data')::jsonb -> 'notes') r where r ->> 'section' = 'policy'),
  7, 'The notes come with their policies');

-- Raportet at December: the closing balance of each account over every month, and its movement in the
-- year's months without the closing entry. Checked before and after the close, account by account.
create function pg_temp.raportet(p_year int) returns text language sql as $$
  with b as (
    select a.code, a.type, sum(b.debit - b.credit) as closing,
           coalesce(sum(b.debit - b.credit) filter (where p.year = p_year), 0)
             - coalesce((select sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
                         where l.account_id = a.id and e.source = 'closing' and extract(year from e.entry_date) = p_year), 0) as movement
    from public.account_balances b join public.accounts a on a.id = b.account_id join public.periods p on p.id = b.period_id
    where b.company_id = current_setting('test.furra')::uuid and p.year <= p_year group by a.id, a.code, a.type)
  select concat_ws('|',
    (select string_agg(code || ' ' || (case when type = 'asset' then closing else -closing end)::numeric(18,2), ',' order by code)
     from b where type in ('asset', 'liability', 'equity') and closing <> 0),
    (select (-sum(closing))::numeric(18,2) from b where type in ('revenue', 'expense')),
    (select string_agg(code || ' ' || (case when type = 'expense' then movement else -movement end)::numeric(18,2), ',' order by code)
     from b where type in ('revenue', 'expense') and movement <> 0));
$$;
create function pg_temp.official(p_year int) returns text language sql as $$
  select concat_ws('|',
    (select string_agg(code || ' ' || amount, ',' order by code) from public.year_balance_sheet(current_setting('test.furra')::uuid, p_year)
     where kind <> 'result' and amount <> 0),
    (select amount from public.year_balance_sheet(current_setting('test.furra')::uuid, p_year) where kind = 'result'),
    (select string_agg(code || ' ' || amount, ',' order by code) from public.year_income_statement(current_setting('test.furra')::uuid, p_year)
     where kind <> 'result' and amount <> 0));
$$;
grant execute on function pg_temp.raportet(int), pg_temp.official(int) to authenticated;
select is(pg_temp.official(2025), pg_temp.raportet(2025), 'Every figure equals Raportet, to the cent');
select is(pg_temp.official(2025), '2610 5700.05,2650 -100.00,3010 5000.00,3400 -100.00|700.05|6020 300.05,7010 1000.10',
  'and they are the figures worked out by hand');

-- ---- The close: the pack is made once ----
reset role;
update public.jobs set status = 'done' where id = current_setting('test.draft')::uuid;
set local role authenticated;
do $$
declare r record;
begin
  for r in select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2025 and month < 12 order by month loop
    perform public.seal_period(r.id, 'Mbyllur');
  end loop;
  perform public.close_year(current_setting('test.furra')::uuid, 2025);
end;
$$;
select is(pg_temp.official(2025), pg_temp.raportet(2025), 'After the close they still equal Raportet');
select set_config('test.final', pg_temp.pack('test.furra', 2025), true);
select is((select is_final and id::text <> current_setting('test.draft') from public.jobs where id = current_setting('test.final')::uuid),
  true, 'After the close the draft isn''t handed out: a final pack is made');
reset role;
update public.jobs set status = 'running' where id = current_setting('test.final')::uuid;
select ok((public.annual_pack_pdf_data(current_setting('test.final')::uuid) ->> 'closed_on')::date
          = (now() at time zone 'Europe/Belgrade')::date, 'It carries the day the year was closed');
update public.jobs set status = 'done' where id = current_setting('test.final')::uuid;
set local role authenticated;
select is(pg_temp.pack('test.furra', 2025), current_setting('test.final'), 'A second download is the same file');
select pg_temp.as_user('0c');
select is(pg_temp.pack('test.furra', 2025), current_setting('test.final'), 'for every member');
reset role;
select throws_ok($$insert into public.jobs (company_id, type, export_kind, target_id, is_final)
  select company_id, type, export_kind, target_id, true from public.jobs where id = current_setting('test.final')::uuid$$,
  '23505', null, 'The database keeps one pack per closed year');
select throws_ok($$insert into public.jobs (company_id, type, export_kind, target_id, is_final)
  values (current_setting('test.furra')::uuid, 'export_pdf', 'reports', pg_temp.month('test.furra', 2025, 12), true)$$,
  '23514', null, 'and only a pack can be final');
update public.jobs set status = 'failed' where id = current_setting('test.final')::uuid;
set local role authenticated;
select isnt(pg_temp.pack('test.furra', 2025), current_setting('test.final'), 'A pack that failed can be asked for again');

select * from finish();
rollback;
