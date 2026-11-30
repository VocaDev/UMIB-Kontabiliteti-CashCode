-- Kontix #155 / #124: queue_import queues the import job of an uploaded batch, for an admin or accountant,
-- once; the worker can then do what the job does (read, write rows, mark the batch ready).
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Fixture: A is admin of Furra, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('1a000000-0000-0000-0000-00000000000a', 'a@import.test'),
  ('1a000000-0000-0000-0000-00000000000b', 'b@import.test'),
  ('1a000000-0000-0000-0000-00000000000d', 'o@import.test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"1a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"1a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2026)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '1a000000-0000-0000-0000-00000000000d', 'owner');
insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('ba000000-0000-0000-0000-0000000000a1', current_setting('test.furra')::uuid,
        (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2610'), 'ProCredit');

-- Four imports of A (written as the owner, to give them known ids): a statement and a chart with their
-- files in Storage, a statement without its file, and one A will cancel.
insert into public.import_batches (id, company_id, kind, bank_account_id, file_name) values
  ('1b000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-0000000000a1', 'tetor.csv'),
  ('1b000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'chart_of_accounts', null, 'plani.csv'),
  ('1b000000-0000-0000-0000-000000000003', current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-0000000000a1', 'bosh.csv'),
  ('1b000000-0000-0000-0000-000000000004', current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-0000000000a1', 'anulluar.csv');
insert into storage.objects (bucket_id, name) values
  ('imports', current_setting('test.furra') || '/1b000000-0000-0000-0000-000000000001'),
  ('imports', current_setting('test.furra') || '/1b000000-0000-0000-0000-000000000002'),
  ('imports', current_setting('test.furra') || '/1b000000-0000-0000-0000-000000000004');

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.queue_import(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.queue_import(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.queue_import(uuid)', 'execute')
  and not has_function_privilege('kontix_worker', 'public.queue_import(uuid)', 'execute'),
  'Only signed-in users queue an import; the worker can''t queue its own work');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"1a000000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.queue_import('1b000000-0000-0000-0000-000000000001')$$, 'P0001', 'KX006', 'The owner (CEO) can''t queue an import');
select set_config('request.jwt.claims', '{"sub":"1a000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.queue_import('1b000000-0000-0000-0000-000000000001')$$, 'P0001', 'KX006', 'B can''t queue A''s import');
select throws_ok($$select public.queue_import('00000000-0000-0000-0000-000000000000')$$, 'P0001', 'KX006', 'An unknown batch looks like someone else''s');
select is((select count(*)::int from public.jobs where target_id = '1b000000-0000-0000-0000-000000000001'), 0, 'B sees no job of A''s');

-- ---------------------------------------------------------------------------
-- A queues
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"1a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.job', public.queue_import('1b000000-0000-0000-0000-000000000001')::text, true);
select is((select (type, status, target_id::text, company_id::text = current_setting('test.furra'), created_by::text, export_kind is null)::text
           from public.jobs where id = current_setting('test.job')::uuid),
  '(import_bank,queued,1b000000-0000-0000-0000-000000000001,t,1a000000-0000-0000-0000-00000000000a,t)',
  'A bank statement is an import_bank job for the batch, queued, with ids only');
select is(public.queue_import('1b000000-0000-0000-0000-000000000001')::text, current_setting('test.job'),
  'Queued again, the same batch gives the same job');
select is((select count(*)::int from public.audit_log where action = 'queue_import' and entity_id = '1b000000-0000-0000-0000-000000000001'), 1,
  'The import is in the audit log once');
select set_config('test.chart_job', public.queue_import('1b000000-0000-0000-0000-000000000002')::text, true);
select is((select type from public.jobs where id = current_setting('test.chart_job')::uuid), 'import_excel',
  'A chart of accounts is an import_excel job');
select throws_ok($$select public.queue_import('1b000000-0000-0000-0000-000000000003')$$, 'P0002', null,
  'A batch whose file isn''t in Storage can''t be queued');
select is((select status from public.import_batches where id = '1b000000-0000-0000-0000-000000000003'), 'uploading',
  'The refused batch stays as it was, so the upload can be tried again');
update public.import_batches set status = 'cancelled' where id = '1b000000-0000-0000-0000-000000000004';
select throws_ok($$select public.queue_import('1b000000-0000-0000-0000-000000000004')$$, 'P0001', 'KX010',
  'A cancelled batch can''t be queued: KX010');
select throws_ok($$insert into public.jobs (company_id, type, target_id) values (current_setting('test.furra')::uuid, 'import_bank', '1b000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'A user can''t write a job by hand');

-- ---------------------------------------------------------------------------
-- The worker does what the job does, as the policies of #122 allow
-- ---------------------------------------------------------------------------
reset role;
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too
set local role kontix_worker;
select is((select (type, target_id::text) from public.jobs where id = current_setting('test.job')::uuid)::text,
  '(import_bank,1b000000-0000-0000-0000-000000000001)', 'The worker reads the job and its batch id');
select lives_ok($$update public.jobs set status = 'running', attempts = attempts + 1 where id = current_setting('test.job')::uuid$$,
  'The worker takes the job');
select lives_ok($$update public.import_batches set status = 'reading' where id = '1b000000-0000-0000-0000-000000000001'$$,
  'The worker marks the batch reading');
select is((select count(*)::int from (select id from public.import_batches
           where id = '1b000000-0000-0000-0000-000000000001' and company_id = current_setting('test.furra')::uuid
             and status = 'reading' for update) locked), 1,
  'It locks the batch it is reading (complete_import), with its column rights');
select lives_ok($$insert into public.import_rows (batch_id, company_id, row_no, fields, error_code)
  select '1b000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, r.row_no, r.fields, r.error_code
  from jsonb_to_recordset('[{"row_no": 2, "fields": {"booking_date": "2026-10-05", "amount": "118.00", "description": "Pagesa", "reference": "R1", "counterparty": "Hotel", "currency": "EUR", "line_hash": "aa"}, "error_code": null},
                            {"row_no": 3, "fields": {"raw": {"amount": "abc"}, "message": "bad", "field": "amount"}, "error_code": "bad_amount"}]'::jsonb)
    as r(row_no int, fields jsonb, error_code text)$$,
  'It writes all the parsed rows in one statement while the batch is reading');
select lives_ok($$update public.import_batches set status = 'ready', file_sha256 = repeat('b', 64),
    summary = '{"line_count": 1, "opening_balance": "0.00", "closing_balance": "118.00"}'
  where id = '1b000000-0000-0000-0000-000000000001'$$,
  'It marks the batch ready with its summary and the file''s hash');
select lives_ok($$update public.jobs set status = 'done' where id = current_setting('test.job')::uuid$$, 'And the job done');
select lives_ok($$update public.import_batches set status = 'reading' where id = '1b000000-0000-0000-0000-000000000002'$$,
  'The chart job starts reading its batch');
select lives_ok($$update public.import_batches set status = 'failed', failure_code = 'bad_header'
    where id in ('1b000000-0000-0000-0000-000000000002', '1b000000-0000-0000-0000-000000000004')
      and status in ('uploading', 'reading')$$,
  'A refused file marks its batch failed with the code, as fail_job does (the cancelled one is not touched)');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"1a000000-0000-0000-0000-00000000000a"}', true);
select is((select status || ' ' || (select count(*) from public.import_rows r where r.batch_id = b.id)
           from public.import_batches b where b.id = '1b000000-0000-0000-0000-000000000001'),
  'ready 2', 'A sees the batch ready with its rows, as the preview of #196 reads it');
select is((select string_agg(status || ':' || coalesce(failure_code, '-'), ',' order by id) from public.import_batches
           where id in ('1b000000-0000-0000-0000-000000000002', '1b000000-0000-0000-0000-000000000004')),
  'failed:bad_header,cancelled:-', 'A sees why the chart failed; the cancelled batch is as A left it');

select * from finish();
rollback;
