-- Kontix #230: what the platform admin reads (users, companies, background jobs, AI usage) and the retry
-- of a failed job. Only the platform admin gets rows; no function returns an amount or a journal line.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- Fixture, as the migration owner. P is the platform admin (a member of no company). Furra (books from
-- 2024): A admin, K accountant, O owner. Market (books from 2030, all months still ahead): B admin.
insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values
  ('7b000000-0000-0000-0000-000000000001', 'p@admin.test', '{"full_name":"Platform Admin"}', '2026-12-01 08:00+00'),
  ('7b000000-0000-0000-0000-000000000002', 'a@admin.test', '{"full_name":"Arta Krasniqi"}', null),
  ('7b000000-0000-0000-0000-000000000003', 'k@admin.test', '{"full_name":"Blerta Gashi","account_type":"accountant"}', null),
  ('7b000000-0000-0000-0000-000000000004', 'o@admin.test', '{"full_name":"Driton Berisha"}', null),
  ('7b000000-0000-0000-0000-000000000005', 'b@admin.test', '{"full_name":"Blerim Hoxha"}', null);
update public.profiles set is_platform_admin = true where id = '7b000000-0000-0000-0000-000000000001';
-- 210 more people, so the page limits can be seen.
insert into auth.users (id, email)
select ('7b000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid, 'many' || n || '@many.test' from generate_series(1, 210) n;
select set_config('request.jwt.claims', '{"sub":"7b000000-0000-0000-0000-000000000005"}', true);
select set_config('test.market', public.create_company('Market Fusha', '811000005', null, true, null, 2030)::text, true);
select set_config('request.jwt.claims', '{"sub":"7b000000-0000-0000-0000-000000000002"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', '811000002', null, true, null, 2024)::text, true);
select public.ledger_post_entry(current_setting('test.furra')::uuid, '2024-03-05', 'Shitje', jsonb_build_array(
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2610'), 'debit', '1234.56'),
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '7010'), 'credit', '1234.56')), 'manual');
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '7b000000-0000-0000-0000-000000000003', 'accountant'),
  (current_setting('test.furra')::uuid, '7b000000-0000-0000-0000-000000000004', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Mbyllur'
where company_id = current_setting('test.furra')::uuid and year = 2024 and month in (1, 2, 3);

-- Furra's background work: a document whose reading failed, an import that failed, a running PDF and a
-- finished backup. AI usage on two days, and one day of Market's.
insert into public.documents (id, company_id, storage_path, file_name, file_sha256, mime_type, size_bytes, status)
values ('7b0000d0-0000-0000-0000-000000000001', current_setting('test.furra')::uuid,
        'documents/' || current_setting('test.furra') || '/7b0000d0-0000-0000-0000-000000000001',
        'fatura.pdf', repeat('a', 64), 'application/pdf', 1000, 'rejected');
insert into public.import_batches (id, company_id, kind, file_name, status, failure_code)
values ('7b0000b0-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'chart_of_accounts',
        'plani.xlsx', 'failed', 'bad_header');
insert into public.jobs (id, company_id, type, export_kind, status, target_id, error_code, attempts, created_at) values
  ('7b0000a0-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'read_document', null, 'failed',
   '7b0000d0-0000-0000-0000-000000000001', 'ai_timeout', 3, now() - interval '4 hours'),
  ('7b0000a0-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'import_excel', null, 'failed',
   '7b0000b0-0000-0000-0000-000000000001', 'bad_header', 1, now() - interval '3 hours'),
  ('7b0000a0-0000-0000-0000-000000000003', current_setting('test.furra')::uuid, 'export_pdf', 'reports', 'running',
   null, null, 1, now() - interval '2 hours'),
  ('7b0000a0-0000-0000-0000-000000000004', current_setting('test.furra')::uuid, 'export_backup', null, 'done',
   null, null, 1, now() - interval '1 hour');
insert into public.ai_usage (company_id, day, count) values
  (current_setting('test.furra')::uuid, '2026-11-30', 4), (current_setting('test.furra')::uuid, '2026-12-01', 7),
  (current_setting('test.market')::uuid, '2026-12-01', 2), (current_setting('test.market')::uuid, '2025-01-01', 9);

create function pg_temp.as_user(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_sub is null then '' else jsonb_build_object('sub', p_sub)::text end, true);
$$;
-- How many rows each of the four reads gives the caller.
create function pg_temp.rows_seen() returns text language sql as $$
  select (select count(*) from public.admin_users()) || '/' || (select count(*) from public.admin_companies())
         || '/' || (select count(*) from public.admin_jobs()) || '/'
         || (select count(*) from public.admin_ai_usage('2026-01-01', '2026-12-31'));
$$;
grant execute on function pg_temp.as_user(text), pg_temp.rows_seen() to authenticated;

-- ---------------------------------------------------------------------------
-- Rights and shape
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.admin_users(text, int, int)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_retry_job(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_users(text, int, int)', 'execute')
  and not has_function_privilege('anon', 'public.admin_companies(text, int, int)', 'execute')
  and not has_function_privilege('anon', 'public.admin_jobs(text, text, int, int)', 'execute')
  and not has_function_privilege('anon', 'public.admin_retry_job(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_ai_usage(date, date)', 'execute'),
  'Signed-in users may call the admin functions (they check the admin themselves); anon may not');
select is((select count(*) from pg_proc p, unnest(p.proallargtypes, p.proargmodes) a (t, m)
           where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' and m = 't'
             and t in ('numeric'::regtype, 'money'::regtype, 'jsonb'::regtype, 'json'::regtype)), 0::bigint,
  'No admin function returns a numeric amount or a json payload');
select is((select count(*) from pg_proc p, unnest(p.proargnames, p.proargmodes) a (n, m)
           where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\_%' and m = 't'
             and n ~ '(amount|debit|credit|balance|line|total|vat|description)'), 0::bigint,
  'nor a column named like an amount, a line or a description');

-- ---------------------------------------------------------------------------
-- Only the platform admin gets rows
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('7b000000-0000-0000-0000-000000000002');
select is(pg_temp.rows_seen(), '0/0/0/0', 'A company admin gets nothing from the four reads');
select pg_temp.as_user('7b000000-0000-0000-0000-000000000003');
select is(pg_temp.rows_seen(), '0/0/0/0', 'nor does an accountant');
select pg_temp.as_user('7b000000-0000-0000-0000-000000000004');
select is(pg_temp.rows_seen(), '0/0/0/0', 'nor an owner (CEO)');
select pg_temp.as_user(null);
select is(pg_temp.rows_seen(), '0/0/0/0', 'nor a call with nobody signed in');
select throws_ok($$select public.admin_retry_job('7b0000a0-0000-0000-0000-000000000001')$$, 'P0001', 'KX006',
  'Nobody signed in can''t retry a job: KX006');
select pg_temp.as_user('7b000000-0000-0000-0000-000000000002');
select throws_ok($$select public.admin_retry_job('7b0000a0-0000-0000-0000-000000000001')$$, 'P0001', 'KX006',
  'nor the company''s own admin: KX006');
select is((select status from public.jobs where id = '7b0000a0-0000-0000-0000-000000000001'), 'failed',
  'and the job stays failed');

-- ---------------------------------------------------------------------------
-- The platform admin's reads
-- ---------------------------------------------------------------------------
select pg_temp.as_user('7b000000-0000-0000-0000-000000000001');
select is((select string_agg(full_name || ':' || email || ':' || account_type || ':' || companies
                             || ':' || coalesce(to_char(last_sign_in_at at time zone 'UTC', 'YYYY-MM-DD'), '-'), ',' order by email)
           from public.admin_users() where email like '%@admin.test'),
  'Arta Krasniqi:a@admin.test:business:1:-,Blerim Hoxha:b@admin.test:business:1:-,'
  || 'Blerta Gashi:k@admin.test:accountant:1:-,Driton Berisha:o@admin.test:business:1:-,'
  || 'Platform Admin:p@admin.test:business:0:2026-12-01',
  'Users: name, email, account type, companies and last sign-in'
  || ' (only P has signed in)');
select is((select string_agg(email, ',') from public.admin_users('  BLERTA ')), 'k@admin.test',
  'The search finds a user by name, ignoring case and spaces');
select is((select string_agg(email, ',') from public.admin_users('  o@admin  ')), 'o@admin.test', 'or by email, ignoring spaces');
select is((select count(*) from public.admin_users(null, 2, 0)), 2::bigint, 'A page of 2');
select is((select count(*) from public.admin_users()) || '/' || (select count(*) from public.admin_users(null, null, null))
           || '/' || (select count(*) from public.admin_users(null, 100000, 0)),
  '50/50/200', '50 rows when no limit is given or it is null, and never more than 200');

select is((select string_agg(name || ':' || nui || ':' || members || ':' || coalesce(last_entry_date::text, '-') || ':' || open_months, ',' order by name)
           from public.admin_companies() where nui in ('811000002', '811000005')),
  'Furra Dardania:811000002:3:2024-03-05:21,Market Fusha:811000005:1:-:0',
  'Companies: NUI, members, the last entry''s date and the open months that have begun');
select is((select string_agg(name, ',') from public.admin_companies('811000005')), 'Market Fusha', 'The search finds a company by NUI');

select is((select string_agg(type || ':' || status || ':' || coalesce(error_code, '-') || ':' || attempts || ':' || company_name, ',' order by created_at)
           from public.admin_jobs() where company_name = 'Furra Dardania'),
  'read_document:failed:ai_timeout:3:Furra Dardania,import_excel:failed:bad_header:1:Furra Dardania,'
  || 'export_pdf:running:-:1:Furra Dardania,export_backup:done:-:1:Furra Dardania',
  'Jobs: type, status, error code, attempts and the company');
select is((select string_agg(type, ',' order by created_at) from public.admin_jobs('failed') where company_name = 'Furra Dardania'), 'read_document,import_excel',
  'filtered by status');
select is((select string_agg(day || ':' || company_name || ':' || calls, ',') from public.admin_ai_usage('2026-11-01', '2026-12-31')
           where company_name in ('Furra Dardania', 'Market Fusha')),
  '2026-12-01:Furra Dardania:7,2026-12-01:Market Fusha:2,2026-11-30:Furra Dardania:4',
  'AI usage per company per day, newest first, only between the two dates');
select throws_ok($$select * from public.admin_ai_usage('2026-12-31', '2026-01-01')$$, 'P0001', 'KX007',
  'Dates the wrong way round: KX007');

-- ---------------------------------------------------------------------------
-- Retry a failed job, once
-- ---------------------------------------------------------------------------
select lives_ok($$select public.admin_retry_job('7b0000a0-0000-0000-0000-000000000001')$$,
  'The platform admin retries the failed document read');
select is((select status || ':' || attempts || ':' || coalesce(error_code, '-') from public.admin_jobs()
           where id = '7b0000a0-0000-0000-0000-000000000001'),
  'queued:0:-', 'The job is queued again with 0 attempts and no error');
select throws_ok($$select public.admin_retry_job('7b0000a0-0000-0000-0000-000000000001')$$, 'P0001', 'KX010',
  'A second retry, now that it is queued: KX010');
select throws_ok($$select public.admin_retry_job('7b0000a0-0000-0000-0000-000000000003')$$, 'P0001', 'KX010',
  'A running job can''t be retried: KX010');

select lives_ok($$select public.admin_retry_job('7b0000a0-0000-0000-0000-000000000002')$$,
  'The platform admin retries the failed import');

reset role;
select is((select j.status || ':' || j.attempts || ':' || coalesce(j.error_code, '-') || ':' || d.status
           from public.jobs j join public.documents d on d.id = j.target_id
           where j.id = '7b0000a0-0000-0000-0000-000000000001'),
  'queued:0:-:reading', 'and its document is reading again');
select is((select j.status || ':' || b.status || ':' || coalesce(b.failure_code, '-') || '|'
           || (select count(*) from public.audit_log l where l.action = 'retry_job' and l.company_id = j.company_id
                 and l.user_id = '7b000000-0000-0000-0000-000000000001')
           from public.jobs j join public.import_batches b on b.id = j.target_id
           where j.id = '7b0000a0-0000-0000-0000-000000000002'),
  'queued:uploading:-|2', 'A failed import goes back to uploading; each retry is in the company''s audit log');

select * from finish();
rollback;
