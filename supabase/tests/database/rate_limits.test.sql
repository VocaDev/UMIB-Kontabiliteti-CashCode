-- Kontix #231: limits per user per hour on uploads, PDF exports, backups and import starts (KX023).
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- ---------------------------------------------------------------------------
-- Fixture. A is admin of Furra and accountant of Market, B is admin of Market.
-- 102 stored PDFs in Furra's folder, 2 in Market's.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('23110000-0000-0000-0000-00000000000a', 'a@limits231.test'),
  ('23110000-0000-0000-0000-00000000000b', 'b@limits231.test');
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Limit', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Limit', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.market')::uuid, '23110000-0000-0000-0000-00000000000a', 'accountant');

-- Document i of Furra is 23110000-0000-0000-0000-00000000000i (i = 1..102); Market's are ...0198 and ...0199.
create function pg_temp.doc(i int) returns uuid language sql as $$
  select ('23110000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid;
$$;
create function pg_temp.sha(i int) returns text language sql as $$
  select md5(i::text) || md5('x' || i::text);
$$;
insert into storage.objects (bucket_id, name, metadata)
select 'documents', current_setting('test.furra') || '/' || pg_temp.doc(i), '{"mimetype": "application/pdf", "size": 1000}'
from generate_series(1, 102) i;
insert into storage.objects (bucket_id, name, metadata)
select 'documents', current_setting('test.market') || '/' || pg_temp.doc(i), '{"mimetype": "application/pdf", "size": 1000}'
from generate_series(198, 199) i;

select is(array[public.rate_limit('upload'), public.rate_limit('export_pdf'), public.rate_limit('export_backup'),
                public.rate_limit('import')], array[100, 60, 5, 20],
  'The limits per user per hour: 100 uploads, 60 PDF exports, 5 backups, 20 import starts');

-- ---------------------------------------------------------------------------
-- Uploads: the 101st in one hour is refused, and nothing of it is saved.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select is((select count(public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(i), 'fatura-' || i || '.pdf', pg_temp.sha(i)))::int
           from generate_series(1, 100) i), 100, 'A uploads 100 documents in an hour');
select throws_ok($$select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(101), 'fatura-101.pdf', pg_temp.sha(101))$$,
  'P0001', 'KX023', 'The 101st upload in the hour is refused with KX023');
select is((select count(*)::int from public.documents where company_id = current_setting('test.furra')::uuid), 100,
  'The refused upload left no document');
select is((select count(*)::int from public.jobs where company_id = current_setting('test.furra')::uuid), 100,
  'and no job for the worker');
select throws_ok($$select public.add_document(current_setting('test.market')::uuid, pg_temp.doc(198), 'fatura-198.pdf', pg_temp.sha(198))$$,
  'P0001', 'KX023', 'The limit is per user, not per company: A can''t upload in Market either');

select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000b"}', true);
select lives_ok($$select public.add_document(current_setting('test.market')::uuid, pg_temp.doc(199), 'fatura.pdf', pg_temp.sha(199))$$,
  'B is not affected by A''s limit');
reset role;

-- An upload older than an hour no longer counts.
select set_config('request.jwt.claims', '', true);
update public.jobs set created_at = now() - interval '61 minutes'
where id = (select id from public.jobs where company_id = current_setting('test.furra')::uuid order by id limit 1);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(101), 'fatura-101.pdf', pg_temp.sha(101))$$,
  'Once one upload is older than an hour, A may upload again');
select throws_ok($$select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(102), 'fatura-102.pdf', pg_temp.sha(102))$$,
  'P0001', 'KX023', 'and the next one is refused again');
reset role;

-- With no signed-in user (the worker, a seed), a job is not limited.
select set_config('request.jwt.claims', '', true);
select lives_ok($$insert into public.jobs (company_id, type, target_id, created_by)
  values (current_setting('test.furra')::uuid, 'read_document', null, '23110000-0000-0000-0000-00000000000a')$$,
  'A job inserted with no signed-in user is not limited');

-- ---------------------------------------------------------------------------
-- Backups: 5 an hour. Finished backups count too.
-- ---------------------------------------------------------------------------
insert into public.jobs (company_id, type, target_id, status, created_by)
select current_setting('test.furra')::uuid, 'export_backup', current_setting('test.furra')::uuid, 'done',
       '23110000-0000-0000-0000-00000000000a'
from generate_series(1, 4);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.request_backup(current_setting('test.furra')::uuid)$$, 'A asks for a 5th backup in the hour');
reset role;
select set_config('request.jwt.claims', '', true);
update public.jobs set status = 'done' where type = 'export_backup' and status = 'queued';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select throws_ok($$select public.request_backup(current_setting('test.furra')::uuid)$$, 'P0001', 'KX023',
  'The 6th backup in the hour is refused');
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000b"}', true);
select lives_ok($$select public.request_backup(current_setting('test.market')::uuid)$$, 'B can still ask for a backup');
reset role;

-- ---------------------------------------------------------------------------
-- PDF exports: 60 an hour.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
insert into public.jobs (company_id, type, export_kind, target_id, status, created_by)
select current_setting('test.furra')::uuid, 'export_pdf', 'reports', p.id, 'done', '23110000-0000-0000-0000-00000000000a'
from public.periods p, generate_series(1, 6)
where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month <= 10;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select throws_ok($$select public.request_export_pdf(current_setting('test.furra')::uuid, 'reports',
    (select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 11))$$,
  'P0001', 'KX023', 'The 61st PDF export in the hour is refused');
reset role;

-- ---------------------------------------------------------------------------
-- Import starts: 20 an hour, bank statements and Excel files together.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
insert into public.jobs (company_id, type, status, created_by)
select current_setting('test.furra')::uuid, case when i % 2 = 0 then 'import_bank' else 'import_excel' end, 'done',
       '23110000-0000-0000-0000-00000000000a'
from generate_series(1, 20) i;
insert into public.import_batches (id, company_id, kind, file_name, created_by) values
  ('23110000-0000-0000-0000-0000000000c1', current_setting('test.furra')::uuid, 'chart_of_accounts', 'plani.xlsx',
   '23110000-0000-0000-0000-00000000000a');
insert into storage.objects (bucket_id, name)
values ('imports', current_setting('test.furra') || '/23110000-0000-0000-0000-0000000000c1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23110000-0000-0000-0000-00000000000a"}', true);
select throws_ok($$select public.queue_import('23110000-0000-0000-0000-0000000000c1')$$, 'P0001', 'KX023',
  'The 21st import start in the hour is refused (bank statements and Excel files count together)');
select is((select status from public.import_batches where id = '23110000-0000-0000-0000-0000000000c1'), 'uploading',
  'and the import is left as it was, to start later');
reset role;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.jobs_rate_limit()', 'execute')
          and not has_function_privilege('anon', 'public.rate_limit(text)', 'execute')
          and not has_function_privilege('authenticated', 'public.rate_limit_action(text)', 'execute'),
  'Only the app reads a limit; nobody calls the trigger or the mapping');
select is((select count(*)::int from public.jobs where created_by = '23110000-0000-0000-0000-00000000000a'
           and created_at > now() - interval '1 hour' and type = 'read_document'), 101,
  'A has 100 uploads in the hour, plus the worker''s job');
select is((select count(*)::int from public.jobs where created_by = '23110000-0000-0000-0000-00000000000b'), 2,
  'B has its upload and its backup');

select * from finish();
rollback;
