-- Kontix #115: load_demo_month posts the October 2026 demo month into the two demo companies, only
-- through the ledger, only once, and leaves a stranger's same-name company alone.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

select ok(not has_function_privilege('anon', 'public.load_demo_month()', 'execute')
  and not has_function_privilege('authenticated', 'public.load_demo_month()', 'execute')
  and not has_function_privilege('service_role', 'public.load_demo_month()', 'execute'),
  'Only the database owner runs load_demo_month');

-- seed.sql already made companies with the same names (and the same books). Keep them as the
-- reference for the balances, and rename them so this test starts with its own companies.
update public.companies set name = name || ' (seed)'
where (name, nui) in (('Arberia Tech Sh.p.k.', '300123456'), ('Dardania Logistics Sh.p.k.', '300654321'));
select cmp_ok((select count(*)::int from public.companies where name like '% (seed)'), '>=', 2,
  'The seed companies are there as the reference');

-- A stranger makes a company with the same name and NUI (NUIs are not unique).
insert into auth.users (id, email) values
  ('b3000000-0000-0000-0000-000000000001', 'stranger@example.com'),
  ('a1000000-0000-0000-0000-000000000001', 'gentian@kontix.com');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b3000000-0000-0000-0000-000000000001"}', true);
select set_config('test.stranger',
  public.create_company('Arberia Tech Sh.p.k.', '300123456', null, true, null, 2026)::text, true);
reset role;
select set_config('request.jwt.claims', '{"sub":"keep-me"}', true);

-- No demo company yet (the stranger's doesn't count): nothing happens.
select lives_ok($$select public.load_demo_month()$$, 'It runs when the demo companies are missing');
select is((select count(*)::int from public.journal_entries), (select count(*)::int from public.journal_entries
  where company_id in (select id from public.companies where name like '% (seed)')),
  'Nothing is posted when the demo companies are missing');
select is((select count(*)::int from public.partners where company_id = current_setting('test.stranger')::uuid), 0,
  'The stranger''s company gets no partners');

-- The demo companies, as the live database has them (setup_demo_accounts, made by Genti).
select public.setup_demo_accounts();
select set_config('test.arberia', (select id::text from public.companies
  where name = 'Arberia Tech Sh.p.k.' and created_by = 'a1000000-0000-0000-0000-000000000001'), true);
select set_config('test.dardania', (select id::text from public.companies
  where name = 'Dardania Logistics Sh.p.k.' and created_by = 'a1000000-0000-0000-0000-000000000001'), true);
select is((select count(*)::int from public.journal_entries
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), 0,
  'The demo companies start with empty books');

-- ---------------------------------------------------------------------------
-- First run
-- ---------------------------------------------------------------------------
select lives_ok($$select public.load_demo_month()$$, 'The first run posts the month');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.arberia')::uuid), 5,
  'Arberia Tech has 5 entries');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.dardania')::uuid), 3,
  'Dardania Logistics has 3 entries');
select is((select count(*)::int from public.journal_entries
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)
             and source = 'import' and source_id is not null and entry_date between '2026-10-01' and '2026-10-31'), 8,
  'All 8 are October 2026 entries from the import source, each with a source id');
select is((select count(*)::int from public.partners
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), 4,
  'The 4 partners are made');
select is((select count(*)::int from (
             select e.id from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
             where e.company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)
             group by e.id having sum(l.debit) <> sum(l.credit) or count(*) < 2) bad), 0,
  'Debits equal credits in every entry, and each has at least 2 lines');
select is((select string_agg(h.last_seq::text, ',' order by co.name) from public.chain_heads h
           join public.companies co on co.id = h.company_id
           where h.company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)),
  '5,3', 'The chains have 5 and 3 entries');
select is(current_setting('request.jwt.claims'), '{"sub":"keep-me"}', 'The JWT claims are put back');

-- The books match the local seed, account by account.
select is_empty($$
  with demo as (
    select a.code, b.debit, b.credit from public.account_balances b join public.accounts a on a.id = b.account_id
    where b.company_id = current_setting('test.arberia')::uuid),
  ref as (
    select a.code, b.debit, b.credit from public.account_balances b join public.accounts a on a.id = b.account_id
    where b.company_id = (select id from public.companies where name = 'Arberia Tech Sh.p.k. (seed)' limit 1))
  (select * from demo except select * from ref) union all (select * from ref except select * from demo)$$,
  'Arberia''s balances match the local seed');
select is_empty($$
  with demo as (
    select a.code, b.debit, b.credit from public.account_balances b join public.accounts a on a.id = b.account_id
    where b.company_id = current_setting('test.dardania')::uuid),
  ref as (
    select a.code, b.debit, b.credit from public.account_balances b join public.accounts a on a.id = b.account_id
    where b.company_id = (select id from public.companies where name = 'Dardania Logistics Sh.p.k. (seed)' limit 1))
  (select * from demo except select * from ref) union all (select * from ref except select * from demo)$$,
  'Dardania''s balances match the local seed');

-- ---------------------------------------------------------------------------
-- Second run: a no-op
-- ---------------------------------------------------------------------------
select set_config('test.hashes', (select string_agg(hash, ',' order by company_id, seq) from public.journal_entries
  where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), true);
select lives_ok($$select public.load_demo_month()$$, 'The second run goes through');
select is((select count(*)::int from public.journal_entries
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), 8,
  'It adds no entry');
select is((select count(*)::int from public.partners
           where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)), 4,
  'It adds no partner');
select is((select string_agg(hash, ',' order by company_id, seq) from public.journal_entries
  where company_id in (current_setting('test.arberia')::uuid, current_setting('test.dardania')::uuid)),
  current_setting('test.hashes'), 'Every entry and hash is as before');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.stranger')::uuid), 0,
  'The stranger''s company never gets an entry');

-- ---------------------------------------------------------------------------
-- The chain is whole (verify_chain checks the role, so it runs as Genti)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-0000-0000-000000000001"}', true);
select is(public.verify_chain(current_setting('test.arberia')::uuid), null::bigint, 'Arberia''s chain is whole');
select is(public.verify_chain(current_setting('test.dardania')::uuid), null::bigint, 'Dardania''s chain is whole');

select * from finish();
rollback;
