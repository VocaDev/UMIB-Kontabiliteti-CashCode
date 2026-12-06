-- Kontix #226, part 2: "Llogari e re" and "Regjistrim i ri" as the app calls them.
-- addAccount inserts into accounts as the user (row security "add accounts as accountant"); the entry form saves
-- a manual draft and posts it (save_draft, post_draft), and rejects the draft when the post is refused.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- Fixture, as the migration owner. A is the accountant of Furra, O its owner (CEO), B is admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

insert into public.companies (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Market Fusha');

insert into public.company_members (company_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'accountant'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'owner'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin');

insert into public.accounts (id, company_id, code, name_sq, type) values
  ('a0000000-0000-0000-0000-000000002610', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2610', 'Banka', 'asset');

-- October is sealed, November is open.
insert into public.periods (company_id, year, month, status, sealed_at, seal_reason) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2026, 10, 'sealed', now(), 'TVSH u dorëzua'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2026, 11, 'open', null, null);

-- A manual entry on the new account: bank 250.00 to "Të ardhura të tjera" 250.00.
create function pg_temp.entry(p_date date, p_account uuid)
returns jsonb language sql as $$
  select jsonb_build_object('id', null, 'company_id', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'entry_date', p_date,
    'description', 'Të ardhura nga qiraja', 'source', 'manual', 'partner_id', null, 'category_id', null, 'document_id', null,
    'lines', jsonb_build_array(
      jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '250.00', 'credit', '0'),
      jsonb_build_object('account_id', p_account, 'debit', '0', 'credit', '250.00')));
$$;
grant execute on function pg_temp.entry(date, uuid) to authenticated;

create temp table ids (name text primary key, id uuid);
grant select, insert on ids to authenticated;

-- ---- "Llogari e re" as the accountant ----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select lives_ok($$
  with added as (
    insert into public.accounts (company_id, code, name_sq, name_en, type, is_postable, is_active)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '7690', 'Të ardhura të tjera', null, 'revenue', true, true)
    returning id)
  insert into ids select 'account', id from added$$,
  'The accountant adds an account, and reads its id back (insert ... returning, as addAccount does)');
select is((select count(*)::int from public.accounts where company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and code = '7690'
  and is_postable and is_active and type = 'revenue'), 1, 'The new account is in the chart, postable and active');
select throws_ok($$insert into public.accounts (company_id, code, name_sq, type)
  values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '7690', 'Përsëri', 'revenue')$$,
  '23505', null, 'A code the company has already is refused (23505, "codeTaken" in the app)');
select throws_ok($$insert into public.accounts (company_id, code, name_sq, type)
  values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', ' ', 'Pa kod', 'revenue')$$,
  '23514', null, 'An empty code is refused by the table');
select throws_ok($$insert into public.accounts (company_id, code, name_sq, type)
  values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '7690', 'Huaj', 'revenue')$$,
  '42501', null, 'The accountant of Furra cannot add an account to Market (42501, KX006 in the app)');

-- ---- "Regjistrim i ri" on the new account ----
select lives_ok($$insert into ids
  select 'nov', public.save_draft(pg_temp.entry('2026-11-20', (select id from ids where name = 'account')))$$,
  'The accountant saves a manual draft that uses the new account');
select lives_ok($$insert into ids select 'nov-entry', public.post_draft((select id from ids where name = 'nov'))$$,
  'and posts it');
select is((select count(*)::int from public.journal_lines l
  where l.entry_id = (select id from ids where name = 'nov-entry')
    and l.account_id = (select id from ids where name = 'account') and l.credit = 250.00), 1,
  'The posted entry has its credit line on the new account');
select is((select sum(credit)::text from public.account_balances where account_id = (select id from ids where name = 'account')),
  '250.00', 'The new account has its balance in November');

-- A date in the sealed October: the post is refused, and the form rejects the draft so it doesn't wait in "Për miratim".
select lives_ok($$insert into ids
  select 'oct', public.save_draft(pg_temp.entry('2026-10-20', (select id from ids where name = 'account')))$$,
  'A draft dated in the sealed month can be saved');
select throws_ok($$select public.post_draft((select id from ids where name = 'oct'))$$, 'P0001', 'KX004',
  'but not posted: KX004');
select lives_ok($$select public.reject_draft((select id from ids where name = 'oct'))$$, 'The form rejects that draft');
select is((select status from public.entry_drafts where id = (select id from ids where name = 'oct')), 'rejected',
  'so it is rejected, not left as an open draft');

-- ---- The owner reads the chart but doesn't add to it ----
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$insert into public.accounts (company_id, code, name_sq, type)
  values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '7691', 'Nga pronari', 'revenue')$$,
  '42501', null, 'The owner cannot add an account (42501)');

reset role;
select * from finish();
rollback;
