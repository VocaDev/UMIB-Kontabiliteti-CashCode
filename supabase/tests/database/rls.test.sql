-- Kontix #52: a user of one company can't read or change another company's data.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- Fixture, as the migration owner. Two companies with one row in every business table.
-- User A is admin of Furra, user B is admin of Market, O is the owner (CEO) of Furra,
-- P is the platform admin and is in no company.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix'),
  ('44444444-4444-4444-4444-444444444444', 'p@test.kontix');

-- The trigger on auth.users already made the profiles; set the values this test needs.
insert into public.profiles (id, full_name, account_type, is_platform_admin) values
  ('11111111-1111-1111-1111-111111111111', 'Arta', 'accountant', false),
  ('22222222-2222-2222-2222-222222222222', 'Blerta', 'business', false),
  ('33333333-3333-3333-3333-333333333333', 'Ora', 'business', false),
  ('44444444-4444-4444-4444-444444444444', 'Platform', 'accountant', true)
on conflict (id) do update
  set full_name = excluded.full_name,
      account_type = excluded.account_type,
      is_platform_admin = excluded.is_platform_admin;

insert into public.companies (id, name, nui) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania', '811204563'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Market Fusha', '811558907');

insert into public.company_members (company_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'owner'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin');

do $$
declare
  c uuid; v_bank uuid; v_rev uuid; v_period uuid; v_partner uuid; v_entry uuid; v_invoice uuid; v_bank_account uuid;
begin
  -- Only the test's own companies: the local database may also hold the demo companies of seed.sql.
  perform set_config('test.company_count', (select count(*) from public.companies)::text, true);
  for c in select id from public.companies where id in ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') loop
    insert into public.accounts (company_id, code, name_sq, type) values (c, '2610', 'Banka', 'asset') returning id into v_bank;
    insert into public.accounts (company_id, code, name_sq, type) values (c, '7010', 'Shitja', 'revenue') returning id into v_rev;
    insert into public.periods (company_id, year, month) values (c, 2026, 10) returning id into v_period;
    insert into public.chain_heads (company_id, last_seq, last_hash) values (c, 1, repeat('a', 64));
    insert into public.partners (company_id, name, nui) values (c, 'Hotel Bjeshka', '811902245') returning id into v_partner;
    insert into public.journal_entries (company_id, period_id, seq, entry_no, entry_date, description, source, prev_hash, hash)
      values (c, v_period, 1, 'SH-2026-0001', '2026-10-20', 'Shitje', 'invoice', repeat('0', 64), repeat('a', 64))
      returning id into v_entry;
    insert into public.journal_lines (entry_id, company_id, line_no, account_id, partner_id, debit, credit) values
      (v_entry, c, 1, v_bank, v_partner, 100, 0),
      (v_entry, c, 2, v_rev, null, 0, 100);
    insert into public.account_balances (company_id, account_id, period_id, debit, credit) values
      (c, v_bank, v_period, 100, 0),
      (c, v_rev, v_period, 0, 100);
    insert into public.invoices (company_id, kind, partner_id, number, issue_date, net_total, gross_total)
      values (c, 'sales', v_partner, 'draft-1', '2026-10-20', 100, 100) returning id into v_invoice;
    insert into public.invoice_lines (invoice_id, company_id, line_no, description, unit_price, account_id, net)
      values (v_invoice, c, 1, 'Bukë', 100, v_rev, 100);
    update public.invoices set number = 'SH-2026-0001', status = 'posted', entry_id = v_entry where id = v_invoice;
    insert into public.bank_accounts (company_id, account_id, bank_name) values (c, v_bank, 'ProCredit')
      returning id into v_bank_account;
    insert into public.bank_lines (company_id, bank_account_id, booking_date, amount, line_hash)
      values (c, v_bank_account, '2026-10-21', 100, 'line-1');
    insert into public.audit_log (company_id, actor, action, entity, entity_id)
      values (c, 'system', 'post', 'journal_entries', v_entry);
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- User A, admin of Furra
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select is((select count(*)::int from public.companies), 1, 'A sees only his own company');
select is((select count(*)::int from public.companies where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in companies');
select is((select count(*)::int from public.company_members where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in company_members');
select is((select count(*)::int from public.accounts where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in accounts');
select is((select count(*)::int from public.periods where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in periods');
select is((select count(*)::int from public.journal_entries where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in journal_entries');
select is((select count(*)::int from public.journal_lines where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in journal_lines');
select is((select count(*)::int from public.account_balances where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in account_balances');
select is((select count(*)::int from public.partners where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in partners');
select is((select count(*)::int from public.invoices where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in invoices');
select is((select count(*)::int from public.invoice_lines where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in invoice_lines');
select is((select count(*)::int from public.bank_accounts where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in bank_accounts');
select is((select count(*)::int from public.bank_lines where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in bank_lines');
select is((select count(*)::int from public.audit_log where company_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), 0, 'A: no row of B in audit_log');
select is((select count(*)::int from public.profiles where id = '22222222-2222-2222-2222-222222222222'), 0, 'A: does not see the profile of B');
select is((select count(*)::int from public.journal_entries), 1, 'A still sees the journal of his own company');

select throws_ok(
  $$insert into public.partners (company_id, name) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'X')$$,
  '42501', null, 'A can''t add a partner to B');
select lives_ok(
  $$update public.companies set name = 'Changed' where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$,
  'A''s update of B runs, but RLS hides the row (checked at the end)');
select throws_ok(
  $$insert into public.journal_entries (company_id, period_id, seq, entry_no, entry_date, description, source, prev_hash, hash)
    select company_id, id, 2, 'X', '2026-10-21', 'X', 'manual', repeat('0', 64), repeat('0', 64) from public.periods limit 1$$,
  '42501', null, 'A can''t write the journal directly, only through the ledger functions');
select lives_ok(
  $$insert into public.invoices (company_id, kind, partner_id, number, issue_date)
    select company_id, 'sales', id, 'draft-2', '2026-10-22' from public.partners limit 1$$,
  'A can still create a draft invoice');
select throws_ok(
  $$update public.invoices
    set status = 'posted', entry_id = (select id from public.journal_entries limit 1)
    where number = 'draft-2'$$,
  '42501', null, 'A can''t mark a draft invoice posted by hand, only post_invoice can');
select throws_ok(
  $$update public.profiles set is_platform_admin = true where id = auth.uid()$$,
  '42501', null, 'A can''t make himself platform admin');
select throws_ok(
  $$select * from public.chain_heads$$,
  '42501', null, 'A can''t read the chain heads');

-- ---------------------------------------------------------------------------
-- O, owner (CEO) of Furra: reads the books, changes nothing
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);

select is((select count(*)::int from public.journal_entries), 1, 'The owner reads the journal of his company');
select throws_ok(
  $$insert into public.partners (company_id, name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'X')$$,
  '42501', null, 'The owner can''t add partners');

-- ---------------------------------------------------------------------------
-- P, platform admin: sees companies, never the books
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444"}', true);

select is((select count(*)::int from public.companies), current_setting('test.company_count')::int,
  'The platform admin sees all companies');
select is((select count(*)::int from public.journal_entries), 0, 'The platform admin sees no journal entries');
select is((select count(*)::int from public.audit_log where company_id is not null), 0, 'The platform admin sees no company audit log');

-- ---------------------------------------------------------------------------
-- anon: nothing
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '', true);

select throws_ok($$select * from public.companies$$, '42501', null, 'A signed-out visitor reads nothing');

reset role;
select is((select name from public.companies where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  'Market Fusha', 'The name of B did not change');

select * from finish();
rollback;
