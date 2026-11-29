-- Kontix #182: file_vat_return stores a month's VAT filing with its EDI number, once, for an admin or
-- accountant of a VAT-registered company; afterwards no line with a VAT code goes into that month (KX013).
-- The months are relative to today, so the test works on any date.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- Fixture: A is admin of Furra (VAT-registered), C its accountant, O its owner; B is admin of Market
-- (VAT-registered) and of Kafe (not VAT-registered). Periods cover last year and this year.
insert into auth.users (id, email) values
  ('fa720000-0000-0000-0000-00000000000a', 'a@vat.test'),
  ('fa720000-0000-0000-0000-00000000000b', 'b@vat.test'),
  ('fa720000-0000-0000-0000-00000000000c', 'c@vat.test'),
  ('fa720000-0000-0000-0000-00000000000d', 'o@vat.test');
select set_config('test.year', (extract(year from current_date)::int - 1)::text, true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, '330000002', current_setting('test.year')::int)::text, true);
select set_config('test.kafe', public.create_company('Kafe pa TVSH', null, null, false, null, current_setting('test.year')::int)::text, true);
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, '330000001', current_setting('test.year')::int)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, 'fa720000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, 'fa720000-0000-0000-0000-00000000000d', 'owner');

-- Last month (over) and this month (not over), and a period by company and month start.
select set_config('test.last', (date_trunc('month', current_date) - interval '1 month')::date::text, true);
select set_config('test.before', (date_trunc('month', current_date) - interval '2 months')::date::text, true);
select set_config('test.this', date_trunc('month', current_date)::date::text, true);
create function pg_temp.period(p_company text, p_start text) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting(p_company)::uuid
    and year = extract(year from p_start::date) and month = extract(month from p_start::date)
$$;
-- A sale of 118.00 (100.00 + 18% VAT) on a date, or the same 100.00 without VAT.
create function pg_temp.sale(p_vat boolean) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_array(
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2610'),
      'debit', case when p_vat then '118.00' else '100.00' end),
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '7010'),
      'credit', '100.00', 'vat_code_id', case when p_vat then (select id from public.vat_codes where code = 'out_18') end,
      'vat_role', case when p_vat then 'base' end))
    || case when p_vat then jsonb_build_array(jsonb_build_object(
      'account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '4720'),
      'credit', '18.00', 'vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', 'tax')) else '[]'::jsonb end)
$$;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.file_vat_return(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.file_vat_return(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.file_vat_return(uuid, text)', 'execute'),
  'Only signed-in users may call file_vat_return');
select ok(has_table_privilege('authenticated', 'public.vat_returns', 'select')
  and not has_table_privilege('authenticated', 'public.vat_returns', 'insert')
  and not has_table_privilege('authenticated', 'public.vat_returns', 'update'),
  'Users read filings and write them only through file_vat_return');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, current_setting('test.last')::date + 4, 'Shitje', pg_temp.sale(true), 'manual')$$,
  'A posts a sale with VAT last month, before filing');

select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.file_vat_return(pg_temp.period('test.furra', current_setting('test.last')), 'EDI-1')$$,
  'P0001', 'KX006', 'The owner (CEO) can''t file: KX006');
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.file_vat_return(pg_temp.period('test.furra', current_setting('test.last')), 'EDI-1')$$,
  'P0001', 'KX006', 'B can''t file for A''s company: KX006');
select throws_ok($$select public.file_vat_return(pg_temp.period('test.kafe', current_setting('test.last')), 'EDI-1')$$,
  '22023', null, 'A company that isn''t VAT-registered has no VAT filing');
select throws_ok($$select public.file_vat_return('00000000-0000-0000-0000-000000000000', 'EDI-1')$$,
  'P0001', 'KX006', 'An unknown month looks like someone else''s: KX006');

-- ---------------------------------------------------------------------------
-- A files last month
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000a"}', true);
select throws_ok($$select public.file_vat_return(pg_temp.period('test.furra', current_setting('test.last')), '   ')$$,
  '22023', null, 'The EDI confirmation number is required');
select throws_ok($$select public.file_vat_return(pg_temp.period('test.furra', current_setting('test.this')), 'EDI-1')$$,
  '22023', null, 'This month isn''t over yet, so it can''t be filed');
select set_config('test.filing', public.file_vat_return(pg_temp.period('test.furra', current_setting('test.last')), ' EDI-2026-000123 ')::text, true);
select is((select (edi_ref, filed_by::text, filed_at is not null, period_id = pg_temp.period('test.furra', current_setting('test.last')))::text
           from public.vat_returns where id = current_setting('test.filing')::uuid),
  '(EDI-2026-000123,fa720000-0000-0000-0000-00000000000a,t,t)', 'The filing keeps the EDI number, who and when');
select throws_ok($$select public.file_vat_return(pg_temp.period('test.furra', current_setting('test.last')), 'EDI-2')$$,
  'P0001', 'KX010', 'A month is filed once: KX010');
select is((select count(*)::int from public.audit_log where action = 'file_vat' and entity_id = current_setting('test.filing')::uuid), 1,
  'The filing is in the audit log');

-- ---------------------------------------------------------------------------
-- The VAT lock
-- ---------------------------------------------------------------------------
select throws_ok($$select public.post_entry(current_setting('test.furra')::uuid, current_setting('test.last')::date + 9, 'Vonë', pg_temp.sale(true), 'manual')$$,
  'P0001', 'KX013', 'A line with a VAT code in the filed month: KX013');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, current_setting('test.last')::date + 9, 'Pa TVSH', pg_temp.sale(false), 'manual')$$,
  'A line without VAT can still be posted in the filed month');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, current_setting('test.this')::date, 'Këtë muaj', pg_temp.sale(true), 'manual')$$,
  'VAT lines in another month are fine');
select throws_ok($$select public.reverse_entry((select id from public.journal_entries where company_id = current_setting('test.furra')::uuid
    and description = 'Shitje'), current_setting('test.last')::date + 10, 'Gabim')$$,
  'P0001', 'KX013', 'A Storno with VAT lines dated in the filed month: KX013 too');

-- The accountant files the month before, and B sees none of A's filings.
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000c"}', true);
select lives_ok($$select public.file_vat_return(pg_temp.period('test.furra', current_setting('test.before')), 'EDI-3')$$,
  'The accountant may file');
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from public.vat_returns where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s filings');
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000d"}', true);
select is((select count(*)::int from public.vat_returns where company_id = current_setting('test.furra')::uuid), 2,
  'The owner reads both filings');

-- ---------------------------------------------------------------------------
-- A filing is final
-- ---------------------------------------------------------------------------
reset role;
select throws_ok($$update public.vat_returns set edi_ref = 'X' where id = current_setting('test.filing')::uuid$$,
  'P0001', 'KX011', 'A filing is never changed');
select throws_ok($$delete from public.vat_returns where id = current_setting('test.filing')::uuid$$,
  'P0001', 'KX011', 'A filing is never deleted');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"fa720000-0000-0000-0000-00000000000a"}', true);
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

select * from finish();
rollback;
