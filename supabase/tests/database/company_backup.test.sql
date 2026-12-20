-- Kontix #128: the full company backup. Only the admin asks; backup_data gives the worker every company
-- table and the chain as canonical text v2 for a running job only; the chain gives the same hashes as
-- verify_chain; the bucket "backups" is read by admins only. Since #232 it also holds the two global VAT
-- lists, so a restore can map the VAT ids to another database's ids by code.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

select ok(not has_function_privilege('anon', 'public.request_backup(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.request_backup(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.request_backup(uuid)', 'execute'),
  'Only signed-in users may ask for a backup');
select ok(not has_function_privilege('anon', 'public.backup_data(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.backup_data(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.backup_data(uuid)', 'execute')
  and has_function_privilege('kontix_worker', 'public.backup_data(uuid)', 'execute'),
  'Only the worker reads the backup data');
select is((select (public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'backups'),
  '(f,52428800,{application/zip})', 'The backups bucket is private, ZIPs only, at most 50 MB');

-- ---------------------------------------------------------------------------
-- Fixture: A is admin of Furra A, C its accountant, O its owner (CEO); B is admin of Market B.
-- Furra A has a sale, its Storno and a partner; Market B has a sale of its own.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('b1280000-0000-0000-0000-00000000000a', 'a@backup.test'),
  ('b1280000-0000-0000-0000-00000000000b', 'b@backup.test'),
  ('b1280000-0000-0000-0000-00000000000c', 'c@backup.test'),
  ('b1280000-0000-0000-0000-00000000000d', 'o@backup.test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000b"}', true);
select set_config('test.b', public.create_company('Market B', null, null, false, null, 2026)::text, true);
select public.post_entry(current_setting('test.b')::uuid, '2026-10-02', 'Shitje B', jsonb_build_array(
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.b')::uuid and code = '2610'), 'debit', '7.00'),
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.b')::uuid and code = '7010'), 'credit', '7.00')),
  'manual');
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000a"}', true);
select set_config('test.a', public.create_company('Furra A', '810000000', null, true, '330000000', 2026)::text, true);
select set_config('test.entry', public.post_entry(current_setting('test.a')::uuid, '2026-10-05', 'Shitje | "tetor"', jsonb_build_array(
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.a')::uuid and code = '2410'), 'debit', '118.00'),
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.a')::uuid and code = '7010'), 'credit', '100.00',
    'vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', 'base'),
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.a')::uuid and code = '4720'), 'credit', '18.00',
    'vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', 'tax')),
  'manual')::text, true);
select public.reverse_entry(current_setting('test.entry')::uuid, '2026-10-06', 'Gabim');
reset role;
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.a')::uuid, 'b1280000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.a')::uuid, 'b1280000-0000-0000-0000-00000000000d', 'owner');
insert into public.partners (company_id, name, nui) values (current_setting('test.a')::uuid, 'Klienti Alfa', '810000001');

-- ---------------------------------------------------------------------------
-- Asking for a backup
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000a"}', true);
select set_config('test.job', public.request_backup(current_setting('test.a')::uuid)::text, true);
select is((select (type, status, target_id::text = current_setting('test.a'), export_kind is null)::text
           from public.jobs where id = current_setting('test.job')::uuid),
  '(export_backup,queued,t,t)', 'The admin queues a backup of the company; the job holds ids only');
select is(public.request_backup(current_setting('test.a')::uuid)::text, current_setting('test.job'),
  'Asking again while it waits gives the same job');
select is((select count(*)::int from public.audit_log where action = 'export_backup'
           and entity_id = current_setting('test.job')::uuid), 1, 'The request is in the audit log once');

select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000c"}', true);
select throws_ok($$select public.request_backup(current_setting('test.a')::uuid)$$, 'P0001', 'KX006',
  'The accountant can''t ask for a backup');
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.request_backup(current_setting('test.a')::uuid)$$, 'P0001', 'KX006',
  'The owner (CEO) can''t ask for a backup');
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.request_backup(current_setting('test.a')::uuid)$$, 'P0001', 'KX006',
  'B can''t ask for A''s backup');
reset role;
select throws_ok($$select public.request_backup(current_setting('test.a')::uuid)$$, 'P0001', 'KX006',
  'Nobody signed in, no backup');

-- ---------------------------------------------------------------------------
-- The worker reads the data, for a running job only
-- ---------------------------------------------------------------------------
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too
set local role kontix_worker;
select throws_ok($$select public.backup_data(current_setting('test.job')::uuid)$$, 'P0001', 'KX006',
  'A queued job gives nothing: the worker must take it first');
update public.jobs set status = 'running' where id = current_setting('test.job')::uuid;
select set_config('test.data', public.backup_data(current_setting('test.job')::uuid)::text, true);
reset role;
create temp table backup as select current_setting('test.data')::jsonb as d;

select is((select d ->> 'company_id' from backup), current_setting('test.a'), 'The backup says which company');
select is((select jsonb_array_length(d -> 'tables' -> 'companies') || ' ' || (d -> 'tables' -> 'companies' -> 0 ->> 'name')
           from backup), '1 Furra A', 'It holds the company''s own row');
select ok((select d -> 'tables' ?& array['accounts', 'periods', 'partners', 'journal_entries', 'journal_lines',
                                         'account_balances', 'invoices', 'invoice_lines', 'documents', 'audit_log',
                                         'company_members', 'categories', 'posting_accounts', 'jobs'] from backup),
  'It holds every company table, the documents list and the audit log included');
select is((select count(*)::int from backup, jsonb_object_keys(d -> 'tables') k), (
  select count(*)::int + 3 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid
  where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attname = 'company_id' and not a.attisdropped),
  'One entry per table with a company_id, the company and the two VAT lists');
select is((select string_agg((v ->> 'id') || ':' || (v ->> 'code'), ',' order by v ->> 'code') from backup, jsonb_array_elements(d -> 'tables' -> 'vat_codes') v),
  (select string_agg(id || ':' || code, ',' order by code) from public.vat_codes),
  'It holds every VAT code with its id (#232: the restore maps the ids by code)');
select is((select string_agg((r ->> 'id') || ':' || (r ->> 'code') || ':' || (r ->> 'valid_from'), ',' order by r ->> 'code', r ->> 'valid_from')
           from backup, jsonb_array_elements(d -> 'tables' -> 'vat_rates') r),
  (select string_agg(id || ':' || code || ':' || valid_from, ',' order by code, valid_from::text) from public.vat_rates),
  'and every VAT rate with its id and the date it starts');
select is((select jsonb_array_length(d -> 'tables' -> 'accounts') from backup),
  (select count(*)::int from public.accounts where company_id = current_setting('test.a')::uuid), 'Every account of A');
select is((select jsonb_array_length(d -> 'tables' -> 'journal_lines') from backup), 6, 'Every journal line of A: 3 and 3 of the Storno');
select is((select count(*)::int from backup, jsonb_each(d -> 'tables') t, jsonb_array_elements(t.value) r
           where t.key <> 'companies' and r ->> 'company_id' <> current_setting('test.a')), 0,
  'No row of another company, in any table');
select is((select jsonb_array_length(d -> 'tables' -> 'partners') || ' ' || (d -> 'tables' -> 'partners' -> 0 ->> 'name') from backup),
  '1 Klienti Alfa', 'The partners of A');

-- The chain: one block per entry, and sha256 of its text is the stored hash.
select is((select jsonb_array_length(d -> 'chain') from backup), 2, 'The chain has both entries of A');
select is((select count(*)::int from backup, jsonb_array_elements(d -> 'chain') c
           join public.journal_entries e on e.company_id = current_setting('test.a')::uuid and e.seq = (c ->> 'seq')::bigint
           where public.ledger_hash(c ->> 'text') = e.hash and c ->> 'hash' = e.hash and c ->> 'prev_hash' = e.prev_hash), 2,
  'sha256 of each canonical text is the hash verify_chain checks');
select is((select string_agg(c ->> 'seq', ',' order by (c ->> 'seq')::int) from backup, jsonb_array_elements(d -> 'chain') c),
  '1,2', 'The chain is in seq order');
select is((select (d -> 'chain' -> 1 ->> 'prev_hash') = (d -> 'chain' -> 0 ->> 'hash') from backup), true,
  'Each entry points to the hash before it');
select ok((select starts_with(d -> 'chain' -> 0 ->> 'text', 'v2|' || current_setting('test.a') || '|1|RK-2026-0001|2026-10-05|Shitje \| "tetor"|-|') from backup),
  'The text is format v2, with | escaped in the description');
select is((select (d -> 'chain' -> 0 ->> 'text') like '%L|2|7010|0.00|100.00|-|out_18|base%' from backup), true,
  'A line carries its account code, amounts and VAT code');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000a"}', true);
select is(public.verify_chain(current_setting('test.a')::uuid), null, 'verify_chain finds the same chain whole');

-- ---------------------------------------------------------------------------
-- The bucket: only the company's admins read a backup
-- ---------------------------------------------------------------------------
reset role;
insert into storage.objects (bucket_id, name) values ('backups', current_setting('test.a') || '/' || current_setting('test.job'));
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'backups'), 1, 'The admin reads A''s backup');
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000c"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'backups'), 0, 'The accountant can''t read it');
select set_config('request.jwt.claims', '{"sub":"b1280000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('backups', current_setting('test.b') || '/b1280000-0000-0000-0000-0000000000ff')$$,
  '42501', null, 'Nobody uploads a backup, not even into their own folder: only the worker writes backups');

select * from finish();
rollback;
