-- Kontix #122: imports. A person starts and cancels a batch, the import job (the real kontix_worker
-- role) writes the rows but never confirms, confirm_import moves good rows into bank_lines or
-- accounts and posts nothing, add_bank_line adds a line typed by hand, and companies never mix.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner');
insert into public.bank_accounts (id, company_id, account_id, bank_name)
select 'ba000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, a.id, 'ProCredit'
from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '2610';

-- The worker's steps, as the import job does them: read, write the rows, mark ready.
create function pg_temp.worker_fills(p_batch uuid, p_rows jsonb, p_summary jsonb, p_sha text) returns void language plpgsql as $$
begin
  update public.import_batches set status = 'reading' where id = p_batch;
  insert into public.import_rows (company_id, batch_id, row_no, fields, error_code)
  select (select company_id from public.import_batches where id = p_batch), p_batch, (r ->> 'row_no')::int, r -> 'fields', r ->> 'error_code'
  from jsonb_array_elements(p_rows) r;
  update public.import_batches set status = 'ready', summary = p_summary, file_sha256 = p_sha where id = p_batch;
end $$;
-- Three statement lines: 1000.00 + 100.00 - 30.50 + 20.00 = 1089.50.
create temp table lines3 as select jsonb_build_array(
  jsonb_build_object('row_no', 2, 'fields', jsonb_build_object('booking_date', '2026-10-02', 'amount', '100.00', 'reference', 'R1', 'counterparty', 'Hotel Bjeshka', 'line_hash', repeat('1', 64))),
  jsonb_build_object('row_no', 3, 'fields', jsonb_build_object('booking_date', '2026-10-03', 'amount', '-30.50', 'reference', 'R2', 'counterparty', null, 'line_hash', repeat('2', 64))),
  jsonb_build_object('row_no', 4, 'fields', jsonb_build_object('booking_date', '2026-10-04', 'amount', '20.00', 'reference', null, 'counterparty', null, 'line_hash', repeat('3', 64)))) as rows;
grant select on lines3 to authenticated, kontix_worker;
grant execute on function pg_temp.worker_fills(uuid, jsonb, jsonb, text) to kontix_worker;
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.confirm_import(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.confirm_import(uuid)', 'execute')
  and not has_function_privilege('kontix_worker', 'public.confirm_import(uuid)', 'execute'),
  'People confirm an import; anon and the import job can''t');
select ok(has_function_privilege('authenticated', 'public.add_bank_line(uuid, date, numeric, text)', 'execute')
  and not has_function_privilege('anon', 'public.add_bank_line(uuid, date, numeric, text)', 'execute'),
  'People add a bank line by hand; anon can''t');
select ok(not has_table_privilege('authenticated', 'public.import_rows', 'insert')
  and not has_table_privilege('authenticated', 'public.bank_statements', 'insert')
  and not has_column_privilege('authenticated', 'public.import_batches', 'summary', 'update'),
  'People never write rows, statements or a batch''s summary');

-- ---------------------------------------------------------------------------
-- Starting a batch
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok($$insert into public.import_batches (company_id, kind, bank_account_id, file_name)
  values (current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-000000000001', 'tetor.csv'),
         (current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-000000000001', 'tetor-sërish.csv'),
         (current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-000000000001', 'gabim.csv'),
         (current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-000000000001', 'me-gabime.csv'),
         (current_setting('test.furra')::uuid, 'bank_statement', 'ba000000-0000-0000-0000-000000000001', 'pa-lexuar.csv'),
         (current_setting('test.furra')::uuid, 'chart_of_accounts', null, 'plani.csv')$$,
  'A starts six imports');
select is((select string_agg(status, ',') from (select distinct status from public.import_batches
           where company_id = current_setting('test.furra')::uuid) s), 'uploading', 'A batch starts as uploading');
select throws_ok($$insert into public.import_batches (company_id, kind, file_name)
  values (current_setting('test.furra')::uuid, 'bank_statement', 'pa-llogari.csv')$$,
  '23514', null, 'A statement needs a bank account');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$insert into public.import_batches (company_id, kind, file_name)
  values (current_setting('test.furra')::uuid, 'chart_of_accounts', 'x.csv')$$,
  '42501', null, 'The owner (view only) can''t start an import');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$insert into public.import_batches (company_id, kind, file_name)
  values (current_setting('test.furra')::uuid, 'chart_of_accounts', 'x.csv')$$,
  '42501', null, 'B can''t start an import in A''s company');
select is((select count(*)::int from public.import_batches where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s imports');
reset role;
select set_config('request.jwt.claims', '', true);
create temp table b as select file_name as key, id from public.import_batches where company_id = current_setting('test.furra')::uuid;
grant select on b to authenticated, kontix_worker;

-- ---------------------------------------------------------------------------
-- The import job writes what it read, and can't confirm
-- ---------------------------------------------------------------------------
set local role kontix_worker;
select throws_ok($$insert into public.import_rows (company_id, batch_id, row_no, fields)
  values (current_setting('test.furra')::uuid, (select id from b where key = 'tetor.csv'), 2, '{}')$$,
  '42501', null, 'The job writes no rows before it starts reading');
select lives_ok($$select pg_temp.worker_fills((select id from b where key = 'tetor.csv'), (select rows from lines3),
  '{"opening_balance": "1000.00", "closing_balance": "1089.50", "from_date": "2026-10-01", "to_date": "2026-10-31", "line_count": 3}',
  repeat('a', 64))$$, 'The job reads the statement, writes its 3 rows and marks it ready');
select lives_ok($$select pg_temp.worker_fills((select id from b where key = 'tetor-sërish.csv'), (select rows from lines3),
  '{"opening_balance": "1000.00", "closing_balance": "1089.50"}', repeat('a', 64))$$, 'The same file, read a second time');
select lives_ok($$select pg_temp.worker_fills((select id from b where key = 'gabim.csv'), (select rows from lines3),
  '{"opening_balance": "1000.00", "closing_balance": "999.00"}', repeat('b', 64))$$, 'A statement whose lines don''t add up');
-- The bad row has fields that look fine and add up, so only its error_code can stop it.
select lives_ok($$select pg_temp.worker_fills((select id from b where key = 'me-gabime.csv'),
  jsonb_build_array(jsonb_build_object('row_no', 2, 'error_code', 'bad_date', 'fields',
    jsonb_build_object('booking_date', '2026-10-05', 'amount', '5.00', 'line_hash', repeat('4', 64)))),
  '{"opening_balance": "0.00", "closing_balance": "5.00"}', repeat('c', 64))$$, 'A statement with a bad row');
select lives_ok($$select pg_temp.worker_fills((select id from b where key = 'plani.csv'), jsonb_build_array(
  jsonb_build_object('row_no', 2, 'fields', jsonb_build_object('code', '2610', 'name_sq', 'Emër tjetër', 'name_en', 'Other', 'type', 'asset')),
  jsonb_build_object('row_no', 3, 'fields', jsonb_build_object('code', '9999', 'name_sq', 'Llogari e re', 'name_en', null, 'type', 'expense'))),
  '{}', repeat('d', 64))$$, 'A chart of accounts with one new and one existing code');
select throws_ok($$select public.confirm_import((select id from b where key = 'tetor.csv'))$$,
  '42501', null, 'The import job can''t confirm');
update public.import_batches set status = 'confirmed' where id = (select id from b where key = 'tetor.csv');
select is((select status from public.import_batches where id = (select id from b where key = 'tetor.csv')), 'ready',
  'The import job can''t mark a batch confirmed either: RLS hides a ready batch from its update');
reset role;

-- ---------------------------------------------------------------------------
-- Confirming
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.confirm_import((select id from b where key = 'tetor.csv'))$$,
  'P0001', 'KX006', 'B can''t confirm A''s import: KX006');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$select public.confirm_import((select id from b where key = 'tetor.csv'))$$,
  'P0001', 'KX006', 'The owner can''t confirm: KX006');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.confirm_import((select id from b where key = 'tetor.csv')), 3, 'A confirms the statement: 3 lines added');
select is((select string_agg(row_no || ':' || booking_date || ':' || amount || ':' || coalesce(counterparty, '-') || ':' || status, ',' order by row_no)
           from public.bank_lines where statement_id is not null and company_id = current_setting('test.furra')::uuid),
  '2:2026-10-02:100.00:Hotel Bjeshka:imported,3:2026-10-03:-30.50:-:imported,4:2026-10-04:20.00:-:imported',
  'The lines are in bank_lines with their statement and row number, as imported');
select is((select opening_balance || ' ' || closing_balance || ' ' || from_date || ' ' || to_date from public.bank_statements
           where company_id = current_setting('test.furra')::uuid), '1000.00 1089.50 2026-10-01 2026-10-31',
  'The statement keeps its balances and dates');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.furra')::uuid), 0,
  'Nothing is posted to the journal');
select is((select status from public.import_batches where id = (select id from b where key = 'tetor.csv')), 'confirmed',
  'The batch is confirmed');
select throws_ok($$select public.confirm_import((select id from b where key = 'tetor.csv'))$$,
  'P0001', 'KX010', 'A batch is confirmed once: KX010');
select throws_ok($$select public.confirm_import((select id from b where key = 'tetor-sërish.csv'))$$,
  'P0001', 'KX010', 'The same statement file twice: KX010');
select throws_ok($$select public.confirm_import((select id from b where key = 'gabim.csv'))$$,
  'P0001', 'KX015', 'Lines that don''t add up to the closing balance: KX015');
select throws_ok($$select public.confirm_import((select id from b where key = 'me-gabime.csv'))$$,
  'P0001', 'KX015', 'A batch with a bad row: KX015');
select throws_ok($$select public.confirm_import((select id from b where key = 'pa-lexuar.csv'))$$,
  'P0001', 'KX015', 'A batch that hasn''t been read: KX015');
select is(public.confirm_import((select id from b where key = 'plani.csv')), 1, 'The chart: only the new code is added');
select is((select string_agg(code || ' ' || name_sq, ',' order by code) from public.accounts
           where company_id = current_setting('test.furra')::uuid and code in ('2610', '9999')),
  '2610 Banka, ProCredit,9999 Llogari e re', 'An existing account is never renamed');

-- Cancelling
select lives_ok($$update public.import_batches set status = 'cancelled' where id = (select id from b where key = 'gabim.csv')$$,
  'A cancels a batch');
update public.import_batches set status = 'cancelled' where id = (select id from b where key = 'tetor.csv');
select is((select string_agg(status, ',' order by key) from public.import_batches i join b on b.id = i.id
           where b.key in ('gabim.csv', 'tetor.csv')), 'cancelled,confirmed', 'A confirmed batch can''t be cancelled');

-- ---------------------------------------------------------------------------
-- A bank line typed by hand
-- ---------------------------------------------------------------------------
select lives_ok($$select public.add_bank_line('ba000000-0000-0000-0000-000000000001', '2026-10-20', -12.30, ' Komision ')$$,
  'A adds a bank line by hand');
select is((select amount || ' ' || reference || ' ' || (statement_id is null) from public.bank_lines where reference = 'Komision'),
  '-12.30 Komision true', 'It has the amount and the text, and no statement');
select throws_ok($$select public.add_bank_line('ba000000-0000-0000-0000-000000000001', '2026-10-20', 0, 'x')$$,
  'P0001', 'KX007', 'Zero: KX007');
select throws_ok($$select public.add_bank_line('ba000000-0000-0000-0000-000000000001', '2026-10-20', 'NaN', 'x')$$,
  'P0001', 'KX007', 'NaN: KX007');
select throws_ok($$select public.add_bank_line('ba000000-0000-0000-0000-000000000001', '2026-10-20', 1.005, 'x')$$,
  'P0001', 'KX007', 'Three decimals: KX007');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.add_bank_line('ba000000-0000-0000-0000-000000000001', '2026-10-20', 5, 'x')$$,
  'P0001', 'KX006', 'B can''t add a line to A''s bank account: KX006');
select is((select count(*)::int from public.bank_statements) + (select count(*)::int from public.import_rows), 0,
  'B sees none of A''s statements or rows');

-- ---------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------
reset role;
select is((select public::text || ' ' || file_size_limit from storage.buckets where id = 'imports'), 'false 10485760',
  'The imports bucket is private and takes at most 10 MB');
set local role authenticated;
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('imports', current_setting('test.furra') || '/' || (select id from b where key = 'plani.csv'))$$,
  '42501', null, 'B can''t upload into A''s imports');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok($$insert into storage.objects (bucket_id, name)
  values ('imports', current_setting('test.furra') || '/' || (select id from b where key = 'plani.csv'))$$,
  'A uploads into the company''s imports');

select * from finish();
rollback;
