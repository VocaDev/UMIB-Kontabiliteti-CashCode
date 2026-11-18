-- Kontix #108, part 1: documents, jobs, AI usage, the Storage bucket and add_document.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (CEO), B is admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

insert into public.companies (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Market Fusha');

insert into public.company_members (company_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'owner'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin');

-- Files "in Storage": the rows the Storage API writes after an upload.
insert into storage.objects (bucket_id, name, metadata) values
  ('documents', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000001',
   '{"mimetype": "image/jpeg", "size": 120000}'),
  ('documents', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000002',
   '{"mimetype": "application/pdf", "size": 50000}'),
  ('documents', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000003',
   '{"mimetype": "image/gif", "size": 1000}'),
  ('documents', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000004',
   '{"mimetype": "image/png", "size": 10485761}'),
  ('documents', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/d0000000-0000-0000-0000-00000000000b',
   '{"mimetype": "image/png", "size": 2000}');

-- ---------------------------------------------------------------------------
-- The bucket
-- ---------------------------------------------------------------------------
select is((select public from storage.buckets where id = 'documents'), false, 'The documents bucket is private');
select is((select file_size_limit from storage.buckets where id = 'documents'), 10485760::bigint,
  'The bucket takes files up to 10 MB');
select is((select allowed_mime_types from storage.buckets where id = 'documents'),
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], 'The bucket takes only JPEG, PNG, WebP and PDF');

-- ---------------------------------------------------------------------------
-- A uploads to Furra
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select is(
  public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000001',
    ' fatura.jpg ', repeat('a', 64)),
  'd0000000-0000-0000-0000-000000000001'::uuid, 'add_document returns the document id');
select is(
  (select mime_type || ' ' || size_bytes || ' ' || status || ' ' || file_name || ' ' || storage_path
   from public.documents where id = 'd0000000-0000-0000-0000-000000000001'),
  'image/jpeg 120000 reading fatura.jpg documents/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000001',
  'The type and the size come from the stored object, and the path keeps the bucket');
select is(
  (select type || ' ' || status || ' ' || attempts from public.jobs where target_id = 'd0000000-0000-0000-0000-000000000001'),
  'read_document queued 0', 'The read_document job is queued in the same call');
select throws_ok(
  $$select public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000002', 'e njëjta.pdf', repeat('a', 64))$$,
  '23505', null, 'The same file twice in one company is rejected');
select throws_ok(
  $$select public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000009', 'x.pdf', repeat('b', 64))$$,
  'P0002', null, 'A document whose file isn''t in Storage is rejected');
select throws_ok(
  $$select public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000003', 'x.gif', repeat('c', 64))$$,
  '23514', null, 'A GIF is rejected by the table, whatever the browser said');
select throws_ok(
  $$select public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000004', 'x.png', repeat('d', 64))$$,
  '23514', null, 'A file above 10 MB is rejected');
select throws_ok(
  $$insert into public.documents (company_id, storage_path, file_name, file_sha256, mime_type, size_bytes)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', 'x', repeat('e', 64), 'image/png', 1)$$,
  '42501', null, 'A user can''t insert a document directly');
select throws_ok(
  $$update public.jobs set status = 'done'$$,
  '42501', null, 'A user can''t move a job');
select is((select count(*)::int from storage.objects where bucket_id = 'documents'), 4,
  'A sees the files of Furra in Storage, not those of Market');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('documents', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/d0000000-0000-0000-0000-000000000005')$$,
  'A uploads a file into Furra''s folder');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('documents', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/d0000000-0000-0000-0000-000000000006')$$,
  '42501', null, 'A can''t upload into Market''s folder');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('documents', 'fatura.jpg')$$,
  '42501', null, 'A file outside a {company}/{document} name is rejected');

-- O, the owner of Furra, uploads too
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select lives_ok(
  $$select public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000002', 'kupon.pdf', repeat('f', 64))$$,
  'The owner of the company uploads a document');

-- ---------------------------------------------------------------------------
-- B, admin of Market, sees nothing of Furra
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is((select count(*)::int from public.documents), 0, 'B: no document of Furra');
select is((select count(*)::int from public.jobs), 0, 'B: no job of Furra');
select is((select count(*)::int from storage.objects where bucket_id = 'documents'), 1, 'B: only his own file in Storage');
select throws_ok(
  $$select public.add_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'd0000000-0000-0000-0000-000000000003', 'x', repeat('9', 64))$$,
  'P0001', 'KX006', 'B can''t add a document to Furra');

-- ---------------------------------------------------------------------------
-- The worker
-- ---------------------------------------------------------------------------
reset role;
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too
set local role kontix_worker;

select is((select count(*)::int from public.jobs where status = 'queued'), 2, 'The worker sees the queued jobs');
select lives_ok(
  $$update public.jobs set status = 'running', attempts = attempts + 1, updated_at = now() - interval '1 hour'
    where target_id = 'd0000000-0000-0000-0000-000000000001'$$,
  'The worker claims a job');
select ok(
  (select updated_at > now() - interval '1 minute' from public.jobs where target_id = 'd0000000-0000-0000-0000-000000000001'),
  'updated_at follows every change of a job');
select throws_ok(
  $$update public.jobs set target_id = gen_random_uuid()$$,
  '42501', null, 'The worker can''t point a job at something else');
select throws_ok(
  $$update public.jobs set error_code = 'Fatura nr. 17 nga Hotel Bjeshka'$$,
  '23514', null, 'An error code is a code, never document data');
select lives_ok(
  $$update public.documents set status = 'waiting' where id = 'd0000000-0000-0000-0000-000000000001'$$,
  'The worker marks a document waiting');
select throws_ok(
  $$update public.documents set status = 'done' where id = 'd0000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'Only posting marks a document done');
select throws_ok(
  $$select name from public.companies$$,
  '42501', null, 'The worker reads only the columns it needs from companies');

-- The daily limit: two reads allowed, the third gets no row back
create temp table usage_runs (n int, got int);
do $$
begin
  for i in 1..3 loop
    with r as (
      insert into public.ai_usage as u (company_id, day, count)
      values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', current_date, 1)
      on conflict (company_id, day) do update set count = u.count + 1 where u.count < 2
      returning count)
    insert into usage_runs select i, (select count(*) from r);
  end loop;
end
$$;
select is((select string_agg(got::text, ',' order by n) from usage_runs), '1,1,0',
  'ai_usage counts reads and stops at the daily limit');
reset role;

select is(
  has_table_privilege('kontix_worker', 'public.documents', 'INSERT, DELETE')
    or has_table_privilege('kontix_worker', 'public.jobs', 'INSERT, DELETE'),
  false, 'The worker can''t add or delete documents or jobs');

select * from finish();
rollback;
