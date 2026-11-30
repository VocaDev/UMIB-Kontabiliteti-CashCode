-- Kontix #80: the ledger core. post_entry, reverse_entry, correct_entry and verify_chain, the hash
-- format v2, and that nothing writes the journal except post_entry, for any role.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(63);

-- Fixture, as the migration owner. A is admin of Furra, O is its owner (CEO), B is admin of Market.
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

insert into public.accounts (id, company_id, code, name_sq, type, is_postable, is_active) values
  ('a0000000-0000-0000-0000-000000002610', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2610', 'Banka', 'asset', true, true),
  ('a0000000-0000-0000-0000-000000007010', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '7010', 'Shitja', 'revenue', true, true),
  ('a0000000-0000-0000-0000-000000004720', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '4720', 'TVSH e pagueshme', 'liability', true, true),
  ('a0000000-0000-0000-0000-000000002000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2000', 'Grup', 'asset', false, true),
  ('a0000000-0000-0000-0000-000000006840', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '6840', 'Joaktive', 'expense', true, false),
  ('b0000000-0000-0000-0000-000000002610', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2610', 'Banka', 'asset', true, true);

insert into public.periods (company_id, year, month, status, sealed_at, seal_reason) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2026, 9, 'sealed', now(), 'TVSH u dorëzua'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2026, 10, 'open', null, null),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2027, 1, 'open', null, null),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 2026, 10, 'open', null, null);

-- The lines of a balanced sale: bank 118 = revenue 100 + VAT 18
create temp table sale as
select jsonb_build_array(
  jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '118.00'),
  jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '100.00',
    'vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', 'base'),
  jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000004720', 'credit', '18.00',
    'vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', 'tax')) as lines;
grant select on sale to authenticated;

-- ---------------------------------------------------------------------------
-- A, admin of Furra, posts
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'Shitje', (select lines from sale), 'manual')$$,
  'A posts a balanced entry');
select is((select count(*)::int from public.journal_entries), 1, 'The entry is in the journal');
select is((select entry_no || ' ' || seq from public.journal_entries), 'RK-2026-0001 1', 'The first entry is RK-2026-0001, seq 1');
select is((select prev_hash from public.journal_entries), repeat('0', 64), 'The first entry starts the chain with 64 zeros');
select is(
  (select hash from public.journal_entries),
  encode(sha256(convert_to(
    'v2|aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa|1|RK-2026-0001|2026-10-20|Shitje|-|' || repeat('0', 64) || chr(10)
    || 'L|1|2610|118.00|0.00|-|-|-' || chr(10)
    || 'L|2|7010|0.00|100.00|-|out_18|base' || chr(10)
    || 'L|3|4720|0.00|18.00|-|out_18|tax', 'UTF8')), 'hex'),
  'The hash is SHA-256 of the canonical text v2, rebuilt here by hand');
select is((select count(*)::int from public.journal_lines), 3, 'The 3 lines are in the journal');
select is(
  (select debit from public.account_balances where account_id = 'a0000000-0000-0000-0000-000000002610'),
  118.00::numeric, 'The balance of the bank account went up by 118.00');
select is(
  (select count(*)::int from public.audit_log where entity = 'journal_entries' and action = 'post'),
  1, 'The posting is in the audit log');

-- Every check rejects, and nothing is written
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '10.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '9.00')), 'manual')$$,
  'P0001', 'KX001', 'Debit and credit not equal: KX001');
select is((select count(*)::int from public.journal_entries), 1, 'A rejected entry writes nothing');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '10.00')), 'manual')$$,
  'P0001', 'KX002', 'One line: KX002');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '10.00', 'credit', '10.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '10.00')), 'manual')$$,
  'P0001', 'KX007', 'A line with both a debit and a credit: KX007');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '-10.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '-10.00')), 'manual')$$,
  'P0001', 'KX007', 'A negative amount: KX007');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '10.005'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '10.005')), 'manual')$$,
  'P0001', 'KX007', 'More than 2 decimals: KX007');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', 'NaN'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', 'NaN')), 'manual')$$,
  'P0001', 'KX007', 'NaN is not an amount, even on both sides: KX007');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', 'Infinity'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', 'Infinity')), 'manual')$$,
  'P0001', 'KX007', 'Infinity is not an amount: KX007');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '1e20'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '1e20')), 'manual')$$,
  'P0001', 'KX007', 'An amount written as 1e20: KX007');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', 1e20),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', 1e20)), 'manual')$$,
  'P0001', 'KX007', 'A JSON number too large for numeric(18,2): KX007');
select is((select count(*)::int from public.account_balances where debit = 'NaN'::numeric or credit = 'NaN'::numeric),
  0, 'No balance became NaN');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002000', 'debit', '10.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '10.00')), 'manual')$$,
  'P0001', 'KX003', 'A group account: KX003');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000006840', 'debit', '10.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '10.00')), 'manual')$$,
  'P0001', 'KX003', 'An inactive account: KX003');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'b0000000-0000-0000-0000-000000002610', 'debit', '10.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '10.00')), 'manual')$$,
  'P0001', 'KX003', 'An account of another company: KX003');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2028-01-15', 'X', (select lines from sale), 'manual')$$,
  'P0001', 'KX005', 'No period for the date: KX005');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-09-15', 'X', (select lines from sale), 'manual')$$,
  'P0001', 'KX004', 'A sealed month: KX004');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '10.00',
      'vat_code_id', (select id from public.vat_codes where code = 'out_18')),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '10.00')), 'manual')$$,
  '23514', null, 'A VAT code without a VAT role is rejected');

-- No double posting: a retry or a double click sends the same source_id
select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-21', 'Shitje me kartë', (select lines from sale),
    'manual', 'cccccccc-0000-0000-0000-000000000001')$$,
  'A posts an entry with a source_id');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-21', 'Shitje me kartë', (select lines from sale),
    'manual', 'cccccccc-0000-0000-0000-000000000001')$$,
  'P0001', 'KX010', 'The same source and source_id posted twice: KX010');

-- A user posts only manual and opening entries: never a reversal, or an entry that claims to come
-- from an invoice, the bank or the month's automatic postings
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-21', 'X', (select lines from sale), 'reversal', null,
    (select id from public.journal_entries where seq = 1))$$,
  'P0001', 'KX006', 'A user can''t post a fake reversal of entry 1: KX006');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-21', 'X', (select lines from sale), 'manual', null,
    (select id from public.journal_entries where seq = 1))$$,
  'P0001', 'KX006', 'A user can''t set reversal_of on a manual entry: KX006');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-21', 'X', (select lines from sale), 'invoice',
    'cccccccc-0000-0000-0000-000000000002')$$,
  'P0001', 'KX006', 'A user can''t post an entry that claims to come from an invoice: KX006');
select throws_ok(
  $$select public.ledger_post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-21', 'X', (select lines from sale), 'reversal', null,
    (select id from public.journal_entries where seq = 1))$$,
  '42501', null, 'A user can''t call the internal ledger_post_entry');
select is(
  (select prev_hash from public.journal_entries where seq = 2),
  (select hash from public.journal_entries where seq = 1),
  'The second entry carries the hash of the first');

-- Storno and "Kam gabuar"
select lives_ok(
  $$select public.reverse_entry((select id from public.journal_entries where seq = 1), '2026-10-22', 'gabim')$$,
  'A reverses the first entry: the fake reversal blocked nothing');
select is(
  (select credit from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source = 'reversal' and l.account_id = 'a0000000-0000-0000-0000-000000002610'),
  118.00::numeric, 'The reversal swaps debit and credit');
select is(
  (select description from public.journal_entries where source = 'reversal'),
  'Stornim i RK-2026-0001: gabim', 'The reversal names the original and the reason');
select throws_ok(
  $$select public.reverse_entry((select id from public.journal_entries where seq = 1), '2026-10-22', 'sërish')$$,
  'P0001', 'KX010', 'An entry is reversed only once: KX010');
select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-22', 'X', (select lines from sale), 'manual',
    (select id from public.journal_entries where seq = 2))$$,
  'A manual entry may carry the id of entry 2 as its source_id');
select lives_ok(
  $$select public.correct_entry((select id from public.journal_entries where seq = 2), jsonb_build_array(
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000002610', 'debit', '59.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000007010', 'credit', '50.00'),
    jsonb_build_object('account_id', 'a0000000-0000-0000-0000-000000004720', 'credit', '9.00')), 'shuma')$$,
  'A still corrects the second entry ("Kam gabuar"): that manual entry can''t block it');
select is((select count(*)::int from public.journal_entries), 6,
  'Correcting posts two entries: the reversal and the corrected one');
select is(
  (select count(*)::int from public.journal_entries c
   join public.journal_entries r on r.id = c.source_id and r.company_id = c.company_id
   where r.reversal_of = (select id from public.journal_entries where seq = 2) and c.source = 'manual'),
  1, 'The reversal points to the original, and the corrected entry to that reversal');
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-31', 'Mbyllja', (select lines from sale), 'closing')$$,
  'P0001', 'KX006', 'A user can''t post a closing entry: KX006');
select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-31', 'Gjendja e hapjes', (select lines from sale), 'opening')$$,
  'A user can post an opening entry');
reset role;
select lives_ok(
  $$select public.ledger_post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-31', 'Mbyllja', (select lines from sale), 'closing')$$,
  'The new sources (closing, depreciation, payroll) go in through the internal function');
set local role authenticated;

-- Entry numbers restart each year; seq runs on for the chain
select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2027-01-15', 'Viti i ri', (select lines from sale))$$,
  'A posts the first entry of 2027 (the source is manual by default)');
select is((select entry_no from public.journal_entries where entry_date = '2027-01-15'), 'RK-2027-0001',
  'The first entry of 2027 is RK-2027-0001');
select is((select seq from public.journal_entries where entry_date = '2027-01-15'),
  (select max(seq) from public.journal_entries), 'seq keeps running for the chain');
select lives_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-30', 'E vonuar', (select lines from sale))$$,
  'A late entry of 2026 is posted after the first one of 2027');
select is(
  (select count(*)::int from (
     select entry_no, 'RK-2026-' || lpad((row_number() over (order by seq))::text, 4, '0') as expected
     from public.journal_entries where entry_date < '2027-01-01') x
   where entry_no <> expected),
  0, 'The 2026 numbers run 0001, 0002, ... without gaps, also after 2027 started');
select is(public.verify_chain('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), null::bigint, 'verify_chain finds the chain whole');

-- ---------------------------------------------------------------------------
-- O, the owner, and B, the admin of another company
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', (select lines from sale), 'manual')$$,
  'P0001', 'KX006', 'The owner can''t post: KX006');
select is(public.verify_chain('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), null::bigint, 'The owner can verify the books');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', (select lines from sale), 'manual')$$,
  'P0001', 'KX006', 'B can''t post into A''s company: KX006');
select throws_ok(
  $$select public.reverse_entry('00000000-0000-0000-0000-000000000000', '2026-10-22', null)$$,
  'P0001', 'KX006', 'B can''t reverse an entry he can''t see: KX006');
select throws_ok(
  $$select public.verify_chain('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')$$,
  'P0001', 'KX006', 'B can''t verify A''s books: KX006');
select is((select count(*)::int from public.journal_entries), 0, 'B sees none of A''s entries');

-- ---------------------------------------------------------------------------
-- Nothing writes the journal except the ledger functions, for any role
-- ---------------------------------------------------------------------------
reset role;
select is(
  (select count(*)::int
   from (values ('public.ledger_escape(text)'),
                ('public.ledger_canonical_text(uuid, bigint, text, date, text, uuid, text, jsonb)'),
                ('public.ledger_hash(text)'),
                ('public.current_user_id()'),
                ('public.ledger_post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid)')) as f(signature)
   where has_function_privilege('authenticated', f.signature, 'execute')
      or has_function_privilege('anon', f.signature, 'execute')
      or has_function_privilege('service_role', f.signature, 'execute')
      or has_function_privilege('kontix_worker', f.signature, 'execute')),
  0, 'Nobody but ledger_owner can call the internal ledger functions');
select is(has_function_privilege('authenticated', 'public.reject_change()', 'execute'), false,
  'The trigger functions of #69 have no EXECUTE for users any more');

set local role service_role;
select throws_ok(
  $$insert into public.journal_entries (company_id, period_id, seq, entry_no, entry_date, description, source, prev_hash, hash)
    select company_id, id, 99, 'X', '2026-10-20', 'X', 'manual', repeat('0', 64), repeat('0', 64) from public.periods limit 1$$,
  '42501', null, 'The service role can''t write the journal');
reset role;

-- The migration owner can't switch to kontix_worker on Supabase, so its rights are read directly.
select is(
  has_table_privilege('kontix_worker', 'public.journal_entries', 'INSERT, UPDATE, DELETE')
    or has_table_privilege('kontix_worker', 'public.journal_lines', 'INSERT, UPDATE, DELETE')
    or has_table_privilege('kontix_worker', 'public.account_balances', 'INSERT, UPDATE, DELETE'),
  false, 'The AI worker can''t write the journal or the balances');
select is(
  has_function_privilege('kontix_worker', 'public.post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid)', 'execute'),
  false, 'The AI worker can''t call post_entry');

set local role anon;
select throws_ok(
  $$select public.post_entry('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-10-20', 'X', '[]', 'manual')$$,
  '42501', null, 'A signed-out visitor can''t call post_entry');
reset role;

-- ---------------------------------------------------------------------------
-- One changed cent breaks the chain at that entry. Only the database owner can switch the
-- append-only trigger off; verify_chain still finds it.
-- ---------------------------------------------------------------------------
alter table public.journal_lines disable trigger journal_lines_append_only;
update public.journal_lines set debit = 118.01
where account_id = 'a0000000-0000-0000-0000-000000002610'
  and entry_id = (select id from public.journal_entries
                  where company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and seq = 1);
alter table public.journal_lines enable trigger journal_lines_append_only;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.verify_chain('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), 1::bigint,
  'A changed cent in entry 1 makes verify_chain stop at entry 1');
reset role;

select is(
  (select last_hash from public.chain_heads where company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  (select hash from public.journal_entries where company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' order by seq desc limit 1),
  'The chain head is the hash of the last entry');

select * from finish();
rollback;
