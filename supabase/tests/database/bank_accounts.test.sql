-- Kontix #155: adding a bank account for a new company, as addBankAccount does it (through RLS, as the user).
-- An admin or accountant adds one on a ledger account of their company, once per ledger account; the owner
-- (CEO) and other companies can't.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

-- Fixture: A is admin of Furra, K its accountant, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('2a000000-0000-0000-0000-00000000000a', 'a@bank.test'),
  ('2a000000-0000-0000-0000-00000000000b', 'b@bank.test'),
  ('2a000000-0000-0000-0000-00000000000c', 'k@bank.test'),
  ('2a000000-0000-0000-0000-00000000000d', 'o@bank.test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"2a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"2a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2026)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '2a000000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '2a000000-0000-0000-0000-00000000000d', 'owner');
select set_config('test.f2610', (select id::text from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2610'), true);
select set_config('test.f2620', (select id::text from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2620'), true);
select set_config('test.m2610', (select id::text from public.accounts where company_id = current_setting('test.market')::uuid and code = '2610'), true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"2a000000-0000-0000-0000-00000000000a"}', true);
select is((select count(*)::int from public.bank_accounts where company_id = current_setting('test.furra')::uuid), 0,
  'A new company has no bank account');
select lives_ok($$insert into public.bank_accounts (company_id, account_id, bank_name, iban)
  values (current_setting('test.furra')::uuid, current_setting('test.f2610')::uuid, 'ProCredit', 'XK051212012345678906')$$,
  'The admin adds one on 2610');
select throws_ok($$insert into public.bank_accounts (company_id, account_id, bank_name)
  values (current_setting('test.furra')::uuid, current_setting('test.f2610')::uuid, 'ProCredit 2')$$,
  '23505', null, 'One bank per ledger account: the same account again is refused (23505, "accountTaken")');
select throws_ok($$insert into public.bank_accounts (company_id, account_id, bank_name)
  values (current_setting('test.furra')::uuid, current_setting('test.m2610')::uuid, 'Huaj')$$,
  '23503', null, 'A ledger account of another company is refused (23503)');
select throws_ok($$insert into public.bank_accounts (company_id, account_id, bank_name)
  values (current_setting('test.market')::uuid, current_setting('test.m2610')::uuid, 'TEB')$$,
  '42501', null, 'A can''t add a bank account to B''s company');

select set_config('request.jwt.claims', '{"sub":"2a000000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$insert into public.bank_accounts (company_id, account_id, bank_name)
  values (current_setting('test.furra')::uuid, current_setting('test.f2620')::uuid, 'TEB')$$,
  '42501', null, 'The owner (CEO) can''t add one');
select is((select bank_name || ' ' || iban from public.bank_accounts where company_id = current_setting('test.furra')::uuid),
  'ProCredit XK051212012345678906', 'The owner sees the one A added');

select set_config('request.jwt.claims', '{"sub":"2a000000-0000-0000-0000-00000000000c"}', true);
select lives_ok($$insert into public.bank_accounts (company_id, account_id, bank_name)
  values (current_setting('test.furra')::uuid, current_setting('test.f2620')::uuid, 'TEB')$$,
  'The accountant adds a second bank on 2620');
select throws_ok($$insert into public.bank_accounts (company_id, account_id, bank_name)
  values (current_setting('test.furra')::uuid, current_setting('test.f2620')::uuid, '   ')$$,
  '23514', null, 'A blank bank name is refused');

select set_config('request.jwt.claims', '{"sub":"2a000000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from public.bank_accounts where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of Furra''s bank accounts');

select * from finish();
rollback;
