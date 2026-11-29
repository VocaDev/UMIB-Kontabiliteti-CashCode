-- Kontix #182: vat_return_preview and file_vat_return. The month's totals per box come from the VAT
-- books; a purchase without a supplier NUI blocks filing; a month is filed once, with its EDI number,
-- after it has ended, by an admin or accountant of a VAT-registered company; then the VAT lock (KX013)
-- refuses new VAT lines in that month.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

-- Fixture, as the migration owner. A is admin of Furra (VAT) and of Kafe (no VAT), O owner of Furra,
-- B admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', '810000000', null, true, '330000000', 2026)::text, true);
select set_config('test.kafe', public.create_company('Kafe pa TVSH', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner');
-- The current month, wherever the clock is, so "not ended yet" is always testable
insert into public.periods (company_id, year, month)
values (current_setting('test.furra')::uuid, extract(year from current_date)::int, extract(month from current_date)::int)
on conflict do nothing;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Muaj pa lëvizje'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

insert into public.partners (id, company_id, name, nui, kind) values
  ('c0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', '811000001', 'customer'),
  ('c0000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Rryma KESCO', '811000002', 'supplier'),
  ('c0000000-0000-0000-0000-000000000003', current_setting('test.furra')::uuid, 'Furnitori pa NUI', null, 'supplier');

create function pg_temp.month_id(p_company text, p_year int, p_month int) returns uuid language sql as $$
  select p.id from public.periods p where p.company_id = current_setting(p_company)::uuid and p.year = p_year and p.month = p_month;
$$;
-- One journal line of Furra, by account code
create function pg_temp.l(p_code text, p_debit text, p_credit text, p_vat text default null,
                          p_role text default null, p_partner uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'partner_id', p_partner,
    'vat_code_id', (select id from public.vat_codes where code = p_vat), 'vat_role', p_role));
$$;
create function pg_temp.post(p_date date, p_lines jsonb) returns uuid language sql as $$
  select public.post_entry(current_setting('test.furra')::uuid, p_date, 'Test', p_lines);
$$;
grant execute on function pg_temp.month_id(text, int, int), pg_temp.l(text, text, text, text, text, uuid),
  pg_temp.post(date, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.file_vat_return(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.vat_return_preview(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.file_vat_return(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.file_vat_return(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.vat_return_preview(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.vat_return_preview(uuid)', 'execute'),
  'Signed-in users may call the two VAT return functions; anon and service_role may not');
select ok(not has_function_privilege('authenticated', 'public.vat_return_data(uuid, int, int)', 'execute')
  and not has_function_privilege('service_role', 'public.vat_return_data(uuid, int, int)', 'execute')
  and not has_function_privilege('authenticated', 'public.reject_vat_line_after_filing()', 'execute'),
  'Nobody calls the internal totals function or the VAT lock trigger function');
select ok(has_table_privilege('authenticated', 'public.vat_returns', 'select')
  and not has_table_privilege('authenticated', 'public.vat_returns', 'insert')
  and not has_table_privilege('authenticated', 'public.vat_returns', 'update')
  and not has_table_privilege('anon', 'public.vat_returns', 'select'),
  'Users read VAT returns but never write them');

-- ---------------------------------------------------------------------------
-- October: a sale at 18%, electricity at 8%, office supplies from a supplier without a NUI
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select pg_temp.post('2026-10-10', jsonb_build_array(
  pg_temp.l('2410', '118.00', null, null, null, 'c0000000-0000-0000-0000-000000000001'),
  pg_temp.l('7010', null, '100.00', 'out_18', 'base', 'c0000000-0000-0000-0000-000000000001'),
  pg_temp.l('4720', null, '18.00', 'out_18', 'tax', 'c0000000-0000-0000-0000-000000000001')));
select pg_temp.post('2026-10-12', jsonb_build_array(
  pg_temp.l('6200', '50.00', null, 'in_8', 'base', 'c0000000-0000-0000-0000-000000000002'),
  pg_temp.l('4710', '4.00', null, 'in_8', 'tax', 'c0000000-0000-0000-0000-000000000002'),
  pg_temp.l('4010', null, '54.00', null, null, 'c0000000-0000-0000-0000-000000000002')));
select pg_temp.post('2026-10-15', jsonb_build_array(
  pg_temp.l('6600', '10.00', null, 'in_18', 'base', 'c0000000-0000-0000-0000-000000000003'),
  pg_temp.l('4710', '1.80', null, 'in_18', 'tax', 'c0000000-0000-0000-0000-000000000003'),
  pg_temp.l('2650', null, '11.80', null, null, 'c0000000-0000-0000-0000-000000000003')));

select set_config('test.preview', public.vat_return_preview(pg_temp.month_id('test.furra', 2026, 10))::text, true);
select is((select p -> 'sales' ->> 'c12' || '/' || (p -> 'sales' ->> 'k1') || '/' || (p ->> 'sales_vat')
           from (select current_setting('test.preview')::jsonb as p) x),
  '100.00/18.00/18.00', 'Sales: base 100.00 in box 12, VAT 18.00 in K1 and box 30');
select is((select p -> 'purchases' ->> 'c43' || '/' || (p -> 'purchases' ->> 'c45') || '/' || (p -> 'purchases' ->> 'k1')
                  || '/' || (p -> 'purchases' ->> 'k2') || '/' || (p ->> 'purchase_vat')
           from (select current_setting('test.preview')::jsonb as p) x),
  '10.00/50.00/1.80/4.00/5.80', 'Purchases: 10.00 in box 43, 50.00 in box 45, K1 1.80, K2 4.00, box 67 5.80');
select is(current_setting('test.preview')::jsonb ->> 'vat_due', '12.20', 'VAT due: 18.00 - 5.80 = 12.20');
select is((select count(*)::int from jsonb_object_keys(current_setting('test.preview')::jsonb -> 'sales'))
          + (select count(*)::int from jsonb_object_keys(current_setting('test.preview')::jsonb -> 'purchases')),
  41, 'Every box of both books is there, 18 sales and 23 purchase columns');
select is((select x ->> 'problem' || '/' || (x ->> 'partner_name')
           from jsonb_array_elements(current_setting('test.preview')::jsonb -> 'problems') x),
  'missing_supplier_nui/Furnitori pa NUI', 'One problem: the office supplies have no supplier NUI');
select is((select (p ->> 'month_ended') || '/' || (p ->> 'filed') || '/' || (p ->> 'ready')
           from (select current_setting('test.preview')::jsonb as p) x),
  'true/false/false', 'October has ended, isn''t filed, and isn''t ready while a problem is left');
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), 'EDI-1')$$,
  'P0001', 'KX009', 'Filing with a problem left: KX009');

-- ---------------------------------------------------------------------------
-- The refusals
-- ---------------------------------------------------------------------------
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), '   ')$$,
  'P0001', 'KX016', 'A blank EDI number: KX016');
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), null)$$,
  'P0001', 'KX016', 'No EDI number: KX016');
select throws_ok(format('select public.file_vat_return(%L, %L)',
    pg_temp.month_id('test.furra', extract(year from current_date)::int, extract(month from current_date)::int), 'EDI-2'),
  'P0001', 'KX017', 'The month that is still running: KX017');
select throws_ok($$select public.vat_return_preview(pg_temp.month_id('test.kafe', 2026, 10))$$,
  'P0001', 'KX006', 'A company that isn''t VAT-registered has no VAT return: KX006');
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.kafe', 2026, 10), 'EDI-3')$$,
  'P0001', 'KX006', 'Nor can it file one: KX006');
select throws_ok($$select public.file_vat_return('00000000-0000-0000-0000-000000000000', 'EDI-4')$$,
  'P0001', 'KX006', 'An unknown month: KX006');

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select is(public.vat_return_preview(pg_temp.month_id('test.furra', 2026, 10)) ->> 'vat_due', '12.20',
  'The owner reads the preview');
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), 'EDI-5')$$,
  'P0001', 'KX006', 'The owner (view only) can''t file: KX006');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.vat_return_preview(pg_temp.month_id('test.furra', 2026, 10))$$,
  'P0001', 'KX006', 'B can''t read A''s VAT return: KX006');
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), 'EDI-6')$$,
  'P0001', 'KX006', 'B can''t file A''s VAT return: KX006');

-- ---------------------------------------------------------------------------
-- A adds the supplier's NUI and files October
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
update public.partners set nui = '811000003' where id = 'c0000000-0000-0000-0000-000000000003';
select is((public.vat_return_preview(pg_temp.month_id('test.furra', 2026, 10)) ->> 'ready')::boolean, true,
  'With the NUI added, October is ready to file');
select set_config('test.filed', public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), '  EDI-2026-10-123 ')::text, true);
select is((select f ->> 'edi_ref' || '/' || (f ->> 'vat_due') || '/' || (f ->> 'filed_by')
           from (select current_setting('test.filed')::jsonb as f) x),
  'EDI-2026-10-123/12.20/11111111-1111-1111-1111-111111111111', 'A files October with the trimmed EDI number');
select is((select r.sales_vat || '/' || r.purchase_vat || '/' || r.vat_due || '/' || (r.boxes -> 'sales' ->> 'c12')
                  || '/' || (r.boxes -> 'purchases' ->> 'c45')
           from public.vat_returns r where r.period_id = pg_temp.month_id('test.furra', 2026, 10)),
  '18.00/5.80/12.20/100.00/50.00', 'The return row keeps the totals and every box');
select throws_ok($$select public.file_vat_return(pg_temp.month_id('test.furra', 2026, 10), 'EDI-7')$$,
  'P0001', 'KX010', 'A month is filed once: KX010');
select is((select (p ->> 'filed') || '/' || (p ->> 'edi_ref') || '/' || (p ->> 'ready')
           from (select public.vat_return_preview(pg_temp.month_id('test.furra', 2026, 10)) as p) x),
  'true/EDI-2026-10-123/false', 'The preview shows October filed with its EDI number');
select is(public.file_vat_return(pg_temp.month_id('test.furra', 2026, 9), 'EDI-2026-09-1') ->> 'vat_due', '0.00',
  'A sealed month without VAT (September) is filed too, with zeros');

-- ---------------------------------------------------------------------------
-- The VAT lock
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.post('2026-10-20', jsonb_build_array(
    pg_temp.l('2650', '11.80', null), pg_temp.l('7010', null, '10.00', 'out_18', 'base'), pg_temp.l('4720', null, '1.80', 'out_18', 'tax')))$$,
  'P0001', 'KX013', 'A new VAT line in the filed October: KX013');
select lives_ok($$select pg_temp.post('2026-10-31', jsonb_build_array(pg_temp.l('6300', '5.00', null), pg_temp.l('1290', null, '5.00')))$$,
  'A line without VAT (depreciation) still posts in October');
select lives_ok($$select pg_temp.post('2026-11-02', jsonb_build_array(
    pg_temp.l('2650', '11.80', null), pg_temp.l('7010', null, '10.00', 'out_18', 'base'), pg_temp.l('4720', null, '1.80', 'out_18', 'tax')))$$,
  'A VAT line in November, not filed, posts');
select is((public.vat_return_preview(pg_temp.month_id('test.furra', 2026, 10)) ->> 'vat_due'), '12.20',
  'October''s VAT is unchanged after the lock');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is((select count(*)::int from public.vat_returns where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s VAT returns');

reset role;
select is((select count(*)::int from public.audit_log l
           where l.action = 'file_vat' and l.company_id = current_setting('test.furra')::uuid
             and l.user_id = '11111111-1111-1111-1111-111111111111'), 2, 'Both filings are in the audit log');
select throws_ok($$update public.vat_returns set edi_ref = 'X'$$, 'P0001', 'KX011', 'A filed return is append-only');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

select * from finish();
rollback;
