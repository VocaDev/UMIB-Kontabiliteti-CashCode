-- Kontix #231: the database checked as a whole, not table by table. The catalog checks read every table,
-- view and function in public, so a table added later fails here if it forgets row security or a policy.
-- Then: company A's stored files are closed to company B, and approve_drafts re-checks every draft.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- ---------------------------------------------------------------------------
-- The catalog. Each test lists the offenders, so a failure names the table to fix.
-- ---------------------------------------------------------------------------
create temp view kx_relations as
  select c.oid, c.relname, c.relkind, c.relrowsecurity, c.reloptions,
         (select count(*) from pg_catalog.pg_policy p where p.polrelid = c.oid) as policies
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm');
-- Any right on the table, or on one of its columns: some grants name columns (import_batches, bank_lines).
create function pg_temp.may_touch(p_role text, p_table oid) returns boolean language sql as $$
  select has_table_privilege(p_role, p_table, 'select, insert, update, delete, truncate, references, trigger')
      or has_any_column_privilege(p_role, p_table, 'select, insert, update, references');
$$;

select is((select string_agg(relname, ', ' order by relname) from kx_relations
           where relkind in ('r', 'p') and not relrowsecurity),
  null, 'Every table in public has row security');
select is((select string_agg(relname, ', ' order by relname) from kx_relations
           where relkind in ('r', 'p') and policies = 0
             and (pg_temp.may_touch('authenticated', oid) or pg_temp.may_touch('anon', oid))),
  null, 'Every table a client role may touch has a policy (a table with no rights and no policy stays closed)');
select is((select string_agg(relname, ', ' order by relname) from kx_relations
           where pg_temp.may_touch('anon', oid)),
  null, 'anon has no right on any table or view in public');
select is((select string_agg(relname, ', ' order by relname) from kx_relations
           where relkind = 'v' and not coalesce(reloptions @> array['security_invoker=true'], false)),
  null, 'Every view reads with the rights of the caller (security_invoker), so row security applies');
select is((select string_agg(relname, ', ' order by relname) from kx_relations
           where relkind = 'm' and (has_table_privilege('authenticated', oid, 'select')
                                    or has_table_privilege('anon', oid, 'select'))),
  null, 'No materialized view (which has no row security) is readable by a client role');
select is((select string_agg(p.proname, ', ' order by p.proname) from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname <> 'health_ping'
             and has_function_privilege('anon', p.oid, 'execute')),
  null, 'Signed out, only health_ping can be called');
select is((select string_agg(p.proname, ', ' order by p.proname) from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.prosecdef
             and not coalesce(p.proconfig @> array['search_path=""'], false)),
  null, 'Every security definer function fixes search_path to empty');

-- Storage: the buckets are private, row security is on, and no Kontix policy is open to everyone.
select is((select string_agg(id, ', ' order by id) from storage.buckets where public), null, 'No bucket is public');
select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'storage.objects'::regclass),
  'storage.objects has row security');
select is((select string_agg(polname, ', ' order by polname) from pg_catalog.pg_policy
           where polrelid = 'storage.objects'::regclass and polname like 'kontix:%'
             and (polroles = '{0}' or 'anon'::regrole = any(polroles))),
  null, 'No Kontix storage policy applies to anon or to everyone');

-- ---------------------------------------------------------------------------
-- Fixture. A is admin of Furra, O its owner (CEO), C its accountant; B is admin of Market.
-- One stored file of Furra in each bucket, and one AI draft per company. The drafts are 'decide' (a
-- supplier the AI doesn't know is never safe), so a caller who passes the role check stops at KX014.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('23100000-0000-0000-0000-00000000000a', 'a@security231.test'),
  ('23100000-0000-0000-0000-00000000000b', 'b@security231.test'),
  ('23100000-0000-0000-0000-00000000000c', 'c@security231.test'),
  ('23100000-0000-0000-0000-00000000000d', 'o@security231.test');
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market 231', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra 231', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '23100000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '23100000-0000-0000-0000-00000000000d', 'owner');

insert into storage.objects (bucket_id, name)
select b, current_setting('test.furra') || '/' || gen_random_uuid()
from unnest(array['documents', 'imports', 'exports', 'backups']) b;

insert into public.entry_drafts (id, company_id, source, entry_date, description, grp, reason) values
  ('23100000-0000-0000-0000-0000000000f1', current_setting('test.furra')::uuid, 'ai', current_date, 'Furra', 'decide', 'Furnitor i ri'),
  ('23100000-0000-0000-0000-0000000000f2', current_setting('test.market')::uuid, 'ai', current_date, 'Market', 'decide', 'Furnitor i ri');
create temp table kx_drafts as select array['23100000-0000-0000-0000-0000000000f1',
  '23100000-0000-0000-0000-0000000000f2']::uuid[] as ids;
grant select on kx_drafts to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Stored files: each company reads only its own folder, and only admins read backups.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from storage.objects), 0,
  'B sees none of Furra''s files, in any bucket, so Storage won''t sign a link to them for B');
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('documents', current_setting('test.furra') || '/' || gen_random_uuid())$$, '42501', null,
  'B can''t put a file into Furra''s folder');
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('imports', current_setting('test.furra') || '/' || gen_random_uuid())$$, '42501', null,
  'nor an import file');
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000a"}', true);
select is((select string_agg(bucket_id, ',' order by bucket_id) from storage.objects),
  'backups,documents,exports,imports', 'Furra''s admin reads its file in every bucket');
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000d"}', true);
select is((select string_agg(bucket_id, ',' order by bucket_id) from storage.objects),
  'documents,exports,imports', 'Furra''s owner (CEO) reads its files but not the backup');
reset role;

-- ---------------------------------------------------------------------------
-- approve_drafts re-checks the role and the company of every draft it gets (P1 of the readiness review).
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000d"}', true);
select is((select string_agg(draft_id::text || '=' || code, ',' order by draft_id) from public.approve_drafts((select ids from kx_drafts))),
  '23100000-0000-0000-0000-0000000000f1=KX006,23100000-0000-0000-0000-0000000000f2=KX006',
  'Furra''s owner (CEO) approves nothing: KX006 for its own draft and for Market''s');
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000b"}', true);
select is((select string_agg(draft_id::text || '=' || code, ',' order by draft_id) from public.approve_drafts((select ids from kx_drafts))),
  '23100000-0000-0000-0000-0000000000f1=KX006,23100000-0000-0000-0000-0000000000f2=KX014',
  'B is refused Furra''s draft (KX006); its own draft passes the role check and stops at the next one (KX014)');
select set_config('request.jwt.claims', '{"sub":"23100000-0000-0000-0000-00000000000c"}', true);
select is((select string_agg(draft_id::text || '=' || code, ',' order by draft_id) from public.approve_drafts((select ids from kx_drafts))),
  '23100000-0000-0000-0000-0000000000f1=KX014,23100000-0000-0000-0000-0000000000f2=KX006',
  'Furra''s accountant passes the role check for Furra''s draft (KX014) and is refused Market''s (KX006)');
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.approve_drafts((select ids from kx_drafts)) where code = 'KX006'), 2,
  'Signed in with no user, every draft is KX006');
reset role;
select is((select count(*)::int from public.entry_drafts where id in (select unnest(ids) from kx_drafts) and status = 'draft'), 2,
  'and none of these calls posted a draft');
select is((select count(*)::int from public.journal_entries
           where company_id in (current_setting('test.furra')::uuid, current_setting('test.market')::uuid)), 0,
  'nor wrote a journal entry');

select * from finish();
rollback;
