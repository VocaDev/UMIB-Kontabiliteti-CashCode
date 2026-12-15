-- Kontix #298: the accountant sends a sealed month's report to the client's CEO. send_month_report and
-- list_month_reports: who may send, only a sealed month, once per month, the PDF job and the audit row,
-- who reads the reports, and that the table is append-only.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- Fixture, as the migration owner. Furra: A admin, K accountant (Blerta Gashi), O owner (the CEO).
-- Market: B admin. Furra's January and February are sealed, March is sealed too, April is open.
insert into auth.users (id, email, raw_user_meta_data) values
  ('7a000000-0000-0000-0000-000000000001', 'a@reports.test', '{"full_name":"Arta Krasniqi"}'),
  ('7a000000-0000-0000-0000-000000000002', 'k@reports.test', '{"full_name":"Blerta Gashi","account_type":"accountant"}'),
  ('7a000000-0000-0000-0000-000000000003', 'o@reports.test', '{"full_name":"Driton Berisha"}'),
  ('7a000000-0000-0000-0000-000000000004', 'b@reports.test', '{"full_name":"Blerim Hoxha"}');
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000004"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '7a000000-0000-0000-0000-000000000002', 'accountant'),
  (current_setting('test.furra')::uuid, '7a000000-0000-0000-0000-000000000003', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Muaji u kontrollua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month in (1, 2, 3);
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Muaji u kontrollua'
where company_id = current_setting('test.market')::uuid and year = 2026 and month = 1;

create function pg_temp.month(p_company text, p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting(p_company)::uuid and year = 2026 and month = p_month;
$$;
create function pg_temp.as_user(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_sub is null then '' else jsonb_build_object('sub', p_sub)::text end, true);
$$;
grant execute on function pg_temp.month(text, int), pg_temp.as_user(text) to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.send_month_report(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.list_month_reports(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.send_month_report(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.list_month_reports(uuid)', 'execute')
  and not has_table_privilege('anon', 'public.client_month_reports', 'select'),
  'Signed-in users may call both functions; anon may not, nor read the table');
select ok(not has_table_privilege('authenticated', 'public.client_month_reports', 'insert')
  and not has_table_privilege('authenticated', 'public.client_month_reports', 'update')
  and not has_table_privilege('authenticated', 'public.client_month_reports', 'delete'),
  'Nobody writes the table directly');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Who may send, and which month
-- ---------------------------------------------------------------------------
select pg_temp.as_user('7a000000-0000-0000-0000-000000000003');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 1), 'Nga CEO')$$,
  'P0001', 'KX006', 'The owner (CEO) can''t send: KX006');
select pg_temp.as_user('7a000000-0000-0000-0000-000000000004');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 1), null)$$,
  'P0001', 'KX006', 'The admin of another company can''t send A''s month: KX006');
select pg_temp.as_user(null);
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 1), null)$$,
  'P0001', 'KX006', 'Nobody signed in: KX006');
select pg_temp.as_user('7a000000-0000-0000-0000-000000000002');
select throws_ok($$select public.send_month_report('7a000000-0000-0000-0000-0000000000ff', null)$$,
  'P0001', 'KX006', 'A month that doesn''t exist: KX006');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 4), null)$$,
  'P0001', 'KX022', 'An open month is refused: KX022, the month isn''t closed yet');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 3), repeat('a', 2001))$$,
  'P0001', 'KX007', 'A note above 2000 characters: KX007');
select is((select count(*) from public.client_month_reports), 0::bigint, 'The refusals wrote nothing');

-- ---------------------------------------------------------------------------
-- The accountant sends January
-- ---------------------------------------------------------------------------
select ok(public.send_month_report(pg_temp.month('test.furra', 1), '  Janari u kontrollua.  ') is not null,
  'The accountant sends January');
select is((select r.note || '|' || r.sent_by || '|' || r.company_id::text
           from public.client_month_reports r where r.period_id = pg_temp.month('test.furra', 1)),
  'Janari u kontrollua.|7a000000-0000-0000-0000-000000000002|' || current_setting('test.furra'),
  'The report keeps the trimmed note, who sent it and the company');
select is((select j.type || '|' || j.export_kind || '|' || j.status || '|' || (j.target_id = r.period_id)::text
           from public.client_month_reports r join public.jobs j on j.id = r.pdf_job_id
           where r.period_id = pg_temp.month('test.furra', 1)),
  'export_pdf|reports|queued|true', 'It queued the reports PDF of that month');
select is((select count(*) from public.audit_log l join public.client_month_reports r on r.id = l.entity_id
           where l.action = 'send_month_report' and l.entity = 'client_month_reports'
             and l.user_id = '7a000000-0000-0000-0000-000000000002'
             and l.data ->> 'month' = '1' and l.data ->> 'pdf_job_id' = r.pdf_job_id::text),
  1::bigint, 'and wrote one audit row');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 1), 'Përsëri')$$,
  'P0001', 'KX010', 'A second send of January: KX010');
select pg_temp.as_user('7a000000-0000-0000-0000-000000000001');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 1), null)$$,
  'P0001', 'KX010', 'also by the admin');
select is(public.send_month_report(pg_temp.month('test.furra', 2), '   ') is not null
          and (select note from public.client_month_reports where period_id = pg_temp.month('test.furra', 2)) is null,
  true, 'The admin sends February; a blank note is no note');
select is((select count(*) from public.jobs where company_id = current_setting('test.furra')::uuid and type = 'export_pdf'),
  2::bigint, 'One PDF job per sent month');

-- ---------------------------------------------------------------------------
-- Who reads the reports
-- ---------------------------------------------------------------------------
select pg_temp.as_user('7a000000-0000-0000-0000-000000000003');
select is((select string_agg(year || '-' || month || ':' || coalesce(note, '-') || ':' || coalesce(sent_by_name, '?'), ',' order by n)
           from public.list_month_reports(current_setting('test.furra')::uuid)
                with ordinality t (id, period_id, year, month, note, sent_by_name, sent_at, pdf_job_id, n)),
  '2026-2:-:Arta Krasniqi,2026-1:Janari u kontrollua.:Blerta Gashi',
  'The CEO reads A''s reports, newest first, with who sent them');
select is((select count(*) from public.list_month_reports(current_setting('test.furra')::uuid) r
           join public.client_month_reports c on c.id = r.id and c.pdf_job_id = r.pdf_job_id and c.period_id = r.period_id),
  2::bigint, 'The list gives each report''s id, month and PDF job');
select is((select count(*) from public.client_month_reports), 2::bigint, 'The CEO reads the table through row security');
select throws_ok($$insert into public.client_month_reports (company_id, period_id, sent_by, pdf_job_id)
                   select company_id, period_id, sent_by, pdf_job_id from public.client_month_reports limit 1$$,
  '42501', null, 'and can''t write it');

select pg_temp.as_user('7a000000-0000-0000-0000-000000000004');
select is((select count(*) from public.list_month_reports(current_setting('test.furra')::uuid)), 0::bigint,
  'Company B''s admin gets none of A''s reports from the list');
select is((select count(*) from public.client_month_reports), 0::bigint, 'nor from the table');
select ok(public.send_month_report(pg_temp.month('test.market', 1), 'Market janar') is not null,
  'B sends its own sealed January');
select is((select string_agg(note, ',') from public.list_month_reports(current_setting('test.market')::uuid)),
  'Market janar', 'and reads only its own report');
select pg_temp.as_user('7a000000-0000-0000-0000-000000000003');
select is((select count(*) from public.list_month_reports(current_setting('test.market')::uuid)), 0::bigint,
  'A''s CEO reads none of B''s');

-- ---------------------------------------------------------------------------
-- Append-only, for everyone
-- ---------------------------------------------------------------------------
reset role;
select throws_ok($$update public.client_month_reports set note = 'Ndryshuar'$$, 'P0001', 'KX011',
  'A sent report can''t be changed, not even by the owner of the tables: KX011');
select throws_ok($$delete from public.client_month_reports$$, 'P0001', 'KX011', 'nor deleted');

select * from finish();
rollback;
