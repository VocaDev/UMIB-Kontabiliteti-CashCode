-- Kontix #106: setup_demo_accounts makes the two demo companies, gives the six demo accounts their
-- roles by email, skips accounts that don't exist, can run again, and each role gets only its rights.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

select ok(not has_function_privilege('anon', 'public.setup_demo_accounts()', 'execute')
  and not has_function_privilege('authenticated', 'public.setup_demo_accounts()', 'execute')
  and not has_function_privilege('service_role', 'public.setup_demo_accounts()', 'execute'),
  'Only the database owner runs setup_demo_accounts');

-- seed.sql already made companies with the same names; rename them so this test starts clean.
update public.companies set name = name || ' (seed)'
where (name, nui) in (('Arberia Tech Sh.p.k.', '300123456'), ('Dardania Logistics Sh.p.k.', '300654321'));

-- ---------------------------------------------------------------------------
-- No demo users: nothing happens
-- ---------------------------------------------------------------------------
select lives_ok($$select public.setup_demo_accounts()$$, 'It runs with no demo users');
select is((select count(*)::int from public.companies
           where name in ('Arberia Tech Sh.p.k.', 'Dardania Logistics Sh.p.k.')), 0,
  'Without Genti or Arianiti no company is made');

-- A stranger makes a company with the same name and NUI (NUIs are not unique) and posts into it.
insert into auth.users (id, email) values ('b2000000-0000-0000-0000-000000000001', 'stranger@example.com');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b2000000-0000-0000-0000-000000000001"}', true);
select lives_ok($$
  select set_config('test.stranger',
    public.create_company('Arberia Tech Sh.p.k.', '300123456', null, true, null, 2026)::text, true);
  select public.post_entry(current_setting('test.stranger')::uuid, '2026-10-01', 'E huaja',
    jsonb_build_array(
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.stranger')::uuid and purpose = 'bank'), 'debit', '5.00'),
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.stranger')::uuid and purpose = 'cash'), 'credit', '5.00')))$$,
  'A stranger makes a same-name company and posts into it');
reset role;

-- ---------------------------------------------------------------------------
-- Five of the six exist (Learti doesn't yet)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000001', 'gentian@kontix.com'),
  ('a1000000-0000-0000-0000-000000000002', 'Arianit@kontix.com'),
  ('a1000000-0000-0000-0000-000000000003', 'albert@kontix.com'),
  ('a1000000-0000-0000-0000-000000000004', 'albatrit@kontix.com'),
  ('a1000000-0000-0000-0000-000000000005', 'edonik@kontix.com');

select lives_ok($$select public.setup_demo_accounts()$$, 'It runs with five of the six users');
select set_config('test.arberia', (select id::text from public.companies
  where name = 'Arberia Tech Sh.p.k.' and created_by = 'a1000000-0000-0000-0000-000000000001'), true);
select set_config('test.dardania', (select id::text from public.companies
  where name = 'Dardania Logistics Sh.p.k.' and created_by = 'a1000000-0000-0000-0000-000000000001'), true);

select is((select count(*)::int from public.companies
           where name in ('Arberia Tech Sh.p.k.', 'Dardania Logistics Sh.p.k.')
             and created_by = 'a1000000-0000-0000-0000-000000000001'), 2,
  'Genti makes the two demo companies');
select is((select string_agg(u.email, ',') from public.company_members m join auth.users u on u.id = m.user_id
           where m.company_id = current_setting('test.stranger')::uuid),
  'stranger@example.com', 'The stranger''s same-name company gets no demo members');
select is(
  (select string_agg(split_part(u.email, '@', 1) || '=' || p.account_type, ',' order by lower(u.email))
   from public.profiles p join auth.users u on u.id = p.id where lower(u.email) like '%@kontix.com'),
  'albatrit=accountant,albert=accountant,Arianit=accountant,edonik=business,gentian=business',
  'The freelancers get the accountant mode, the others own business');
select is((select count(*)::int from public.periods where company_id = current_setting('test.arberia')::uuid and year = 2026)
        + (select count(*)::int from public.accounts where company_id = current_setting('test.dardania')::uuid)
        + (select count(*)::int from public.chain_heads
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)),
  12 + 46 + 2, 'They come from create_company: 12 months of 2026, the chart and a chain head');
select is(
  (select string_agg(split_part(u.email, '@', 1) || '=' || m.role, ',' order by lower(u.email))
   from public.company_members m join auth.users u on u.id = m.user_id
   where m.company_id = current_setting('test.dardania')::uuid),
  'albatrit=accountant,albert=accountant,Arianit=admin,edonik=owner,gentian=admin',
  'Each user has the role of Creds.md, matched by email whatever the case');
select is((select count(*)::int from public.company_members where company_id = current_setting('test.arberia')::uuid), 5,
  'The five users are members of the other company too');
select is((select string_agg(split_part(u.email, '@', 1), ',') from public.profiles p join auth.users u on u.id = p.id
           where p.is_platform_admin and lower(u.email) like '%@kontix.com'),
  'gentian', 'Only Genti is platform admin');

-- ---------------------------------------------------------------------------
-- Learti signs up later; running it again adds him and changes nothing else
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('a1000000-0000-0000-0000-000000000006', 'leart@kontix.com');
select lives_ok($$select public.setup_demo_accounts()$$, 'It runs again');
select is((select count(*)::int from public.companies
           where name in ('Arberia Tech Sh.p.k.', 'Dardania Logistics Sh.p.k.')), 3,
  'Running again makes no new company (the two demo ones and the stranger''s)');
select is((select count(*)::int from public.company_members
           where user_id = 'a1000000-0000-0000-0000-000000000006' and role = 'owner'
             and company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), 2,
  'Learti is now owner of both companies');
select is((select count(*)::int from public.company_members
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), 12,
  'Six members in each company, no duplicates');

-- ---------------------------------------------------------------------------
-- What each one sees
-- ---------------------------------------------------------------------------
select set_config('test.all_companies', (select count(*)::text from public.companies), true);
create function pg_temp.demo_seen(p_user uuid) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user)::text, true);
  return (select string_agg(name, ',' order by name) from public.companies);
end;
$$;
set local role authenticated;

select is(pg_temp.demo_seen('a1000000-0000-0000-0000-000000000002'), 'Arberia Tech Sh.p.k.,Dardania Logistics Sh.p.k.',
  'Arianiti (admin) sees only the two demo companies');
select is(pg_temp.demo_seen('a1000000-0000-0000-0000-000000000003'), 'Arberia Tech Sh.p.k.,Dardania Logistics Sh.p.k.',
  'Alberti (accountant) sees only the two demo companies');
select is(pg_temp.demo_seen('a1000000-0000-0000-0000-000000000004'), 'Arberia Tech Sh.p.k.,Dardania Logistics Sh.p.k.',
  'Albatriti (accountant) sees only the two demo companies');
select is(pg_temp.demo_seen('a1000000-0000-0000-0000-000000000005'), 'Arberia Tech Sh.p.k.,Dardania Logistics Sh.p.k.',
  'Edoniki (owner) sees only the two demo companies');
select is(pg_temp.demo_seen('a1000000-0000-0000-0000-000000000006'), 'Arberia Tech Sh.p.k.,Dardania Logistics Sh.p.k.',
  'Learti (owner) sees only the two demo companies');
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000001"}', true);
select is((select count(*)::text from public.companies), current_setting('test.all_companies'),
  'Genti, as platform admin, sees every company');

-- ---------------------------------------------------------------------------
-- What each role may do
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000003"}', true);
select lives_ok($$
  select public.post_entry(current_setting('test.arberia')::uuid, '2026-10-15', 'Shitje demo',
    jsonb_build_array(
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.arberia')::uuid and purpose = 'bank'), 'debit', '100.00'),
      jsonb_build_object('account_id', (select account_id from public.categories
        where company_id = current_setting('test.arberia')::uuid and label_sq = 'Shitje produktesh'), 'credit', '100.00')))$$,
  'Alberti (accountant) posts an entry');
select throws_ok($$insert into public.company_members (company_id, user_id, role)
  values (current_setting('test.arberia')::uuid, 'a1000000-0000-0000-0000-000000000003', 'admin')$$,
  '42501', null, 'Alberti (accountant) can''t invite or add members');
update public.companies set name = 'Nga kontabilisti' where id = current_setting('test.arberia')::uuid;
select is((select name from public.companies where id = current_setting('test.arberia')::uuid), 'Arberia Tech Sh.p.k.',
  'Alberti (accountant) can''t change the company settings');

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000005"}', true);
select throws_ok($$
  select public.post_entry(current_setting('test.arberia')::uuid, '2026-10-16', 'Nga pronari',
    jsonb_build_array(
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.arberia')::uuid and purpose = 'bank'), 'debit', '10.00'),
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.arberia')::uuid and purpose = 'cash'), 'credit', '10.00')))$$,
  'P0001', 'KX006', 'Edoniki (owner) can''t post');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.arberia')::uuid), 1,
  'Edoniki (owner) reads the books');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.stranger')::uuid), 0,
  'Edoniki reads none of the stranger''s entries');

select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000001"}', true);
select is(public.verify_chain(current_setting('test.arberia')::uuid), null::bigint, 'The demo company''s chain is whole');

select * from finish();
rollback;
