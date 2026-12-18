-- Kontix #108, part 2: entry drafts, the append-only AI decision log and the "never safe" trigger,
-- with the worker's rights tested as the real kontix_worker role.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- Fixture, as the migration owner. A is admin of Furra, B is admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix');

insert into public.companies (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Market Fusha');

insert into public.company_members (company_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin');

insert into public.accounts (id, company_id, code, name_sq, type) values
  ('a0000000-0000-0000-0000-000000006840', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '6840', 'Shpenzime', 'expense'),
  ('a0000000-0000-0000-0000-000000004010', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '4010', 'Furnitorët', 'liability'),
  ('b0000000-0000-0000-0000-000000006840', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '6840', 'Shpenzime', 'expense');

-- Hotel Bjeshka is a known supplier (3 posted drafts); Furnitori i Ri is new.
insert into public.partners (id, company_id, name, nui, kind) values
  ('a0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Hotel Bjeshka', '811902245', 'supplier'),
  ('a0000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furnitori i Ri', '811000001', 'supplier');

insert into public.periods (id, company_id, year, month) values
  ('a0000000-0000-0000-0000-0000000000f1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   extract(year from current_date)::int, extract(month from current_date)::int);

insert into public.journal_entries (id, company_id, period_id, seq, entry_no, entry_date, description, source, prev_hash, hash)
select ('e0000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'a0000000-0000-0000-0000-0000000000f1', n, 'RK-T-' || n, current_date, 'Blerje', 'manual', repeat('0', 64), repeat('a', 64)
from generate_series(1, 3) as n;
insert into public.entry_drafts (company_id, source, status, entry_date, description, partner_id, entry_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'manual', 'posted', current_date, 'Blerje',
  'a0000000-0000-0000-0000-0000000000a1', ('e0000000-0000-0000-0000-00000000000' || n)::uuid
from generate_series(1, 3) as n;
-- And one manual draft a person is still writing
insert into public.entry_drafts (id, company_id, source, entry_date, description)
values ('d0000000-0000-0000-0000-0000000000d1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'manual', current_date, 'Qiraja');

-- What the worker reads from a normal receipt: EUR, 100.00, this month
create temp table ok_fields as
select '{"fields": {"currency": "EUR", "total_gross": "100.00", "document_kind": "receipt",
                    "totals_by_rate": [{"vat_rate": "18", "net": "84.75", "vat": "15.25"}]},
         "confidence": {"total_gross": 0.99}}'::jsonb as f;
grant select on ok_fields to kontix_worker;

-- An AI draft as the worker inserts it, returning the group the trigger left
create function pg_temp.ai_draft(p_partner uuid, p_date date, p_fields jsonb, p_company uuid default 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
returns text language sql as $$
  insert into public.entry_drafts (company_id, source, status, entry_date, description, partner_id, grp, reason, ai_fields)
  values (p_company, 'ai', 'draft', p_date, 'Fatura', p_partner, 'safe', 'Gjithçka në rregull', p_fields)
  returning grp;
$$;

grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too

-- ---------------------------------------------------------------------------
-- "Never safe", as the worker
-- ---------------------------------------------------------------------------
set local role kontix_worker;

select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date, (select f from ok_fields)), 'safe',
  'A normal receipt of a known supplier stays safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a2', current_date, (select f from ok_fields)), 'decide',
  'A safe draft from a new supplier (fewer than 3 posted) is stored as decide');
select is(pg_temp.ai_draft(null, current_date, (select f from ok_fields)), 'decide',
  'A safe draft with no known supplier is stored as decide');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date,
    jsonb_set((select f from ok_fields), '{fields,currency}', '"USD"')), 'decide',
  'Foreign currency is never safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date,
    (select f from ok_fields) #- '{fields,currency}'), 'decide',
  'An unknown currency is never safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', (date_trunc('month', current_date) - interval '1 day')::date,
    (select f from ok_fields)), 'decide',
  'A date in an earlier month is never safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date,
    jsonb_set((select f from ok_fields), '{fields,total_gross}', '"-100.00"')), 'decide',
  'A credit note (negative total) is never safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date,
    jsonb_set((select f from ok_fields), '{fields,totals_by_rate}', '[{"vat_rate": "18", "net": "-84.75", "vat": "-15.25"}]')), 'decide',
  'A credit note (negative VAT summary) is never safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date,
    jsonb_set((select f from ok_fields), '{fields,total_gross}', '"1000.01"')), 'decide',
  'A total above the company''s limit (1000.00) is never safe');
select is(pg_temp.ai_draft('a0000000-0000-0000-0000-0000000000a1', current_date,
    jsonb_set((select f from ok_fields), '{fields,total_gross}', '"njëqind"')), 'decide',
  'A total that can''t be read is never safe');

-- The lines come after the draft, and their trigger checks again
create temp table safe_draft as
select id from public.entry_drafts where grp = 'safe' limit 1;
select lives_ok(
  $$insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, debit, credit, vat_code_id, vat_role)
    select id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 1, 'a0000000-0000-0000-0000-000000006840', 100, 0, null, null from safe_draft$$,
  'The worker adds a line to its AI draft');
select is((select grp from public.entry_drafts where id = (select id from safe_draft)), 'safe',
  'A normal line keeps the draft safe');
select lives_ok(
  $$insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, debit, credit, vat_code_id, vat_role)
    select id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 2, 'a0000000-0000-0000-0000-000000006840', 18, 0,
      (select v.id from public.vat_codes v where v.code = 'rc_services_abroad'), 'tax' from safe_draft$$,
  'The worker adds a reverse-charge line');
select is((select grp from public.entry_drafts where id = (select id from safe_draft)), 'decide',
  'A reverse-charge line turns the draft into decide');
select lives_ok(
  $$insert into public.ai_decisions (company_id, draft_id, model_version, fields, confidence, grp, reason)
    select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', id, 'test-model', '{}', '{}', 'safe', 'Gjithçka në rregull' from safe_draft$$,
  'The worker logs its decision');

-- What the worker may not do
select throws_ok(
  $$insert into public.entry_drafts (company_id, source, status, entry_date, description)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'manual', 'draft', current_date, 'X')$$,
  '42501', null, 'The worker inserts only AI drafts');
select throws_ok(
  $$insert into public.entry_drafts (company_id, source, status, entry_date, description)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ai', 'posted', current_date, 'X')$$,
  '42501', null, 'The worker can''t insert a posted draft');
select throws_ok(
  $$insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, debit)
    values ('d0000000-0000-0000-0000-0000000000d1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 9, 'a0000000-0000-0000-0000-000000006840', 1)$$,
  '42501', null, 'The worker can''t add lines to a person''s draft');
select throws_ok(
  $$update public.entry_drafts set grp = 'safe'$$,
  '42501', null, 'The worker can''t change a draft');
select throws_ok(
  $$insert into public.ai_decisions (company_id, draft_id, approved_by, approved_at)
    select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', id, '11111111-1111-1111-1111-111111111111', now() from safe_draft$$,
  '42501', null, 'The worker can''t record an approval');
select throws_ok(
  $$select count(*) from public.journal_entries$$,
  '42501', null, 'The worker can''t even read the journal');
reset role;

select is((select grp from public.ai_decisions where draft_id = (select id from safe_draft)), 'decide',
  'The log never says safe for a draft that isn''t');

select is(
  has_table_privilege('kontix_worker', 'public.journal_entries', 'SELECT, INSERT, UPDATE, DELETE')
    or has_table_privilege('kontix_worker', 'public.journal_lines', 'SELECT, INSERT, UPDATE, DELETE')
    or has_table_privilege('kontix_worker', 'public.account_balances', 'SELECT, INSERT, UPDATE, DELETE')
    or has_table_privilege('kontix_worker', 'public.periods', 'SELECT, INSERT, UPDATE, DELETE')
    or has_table_privilege('kontix_worker', 'public.chain_heads', 'SELECT, INSERT, UPDATE, DELETE')
    or has_any_column_privilege('kontix_worker', 'public.invoices', 'SELECT, INSERT, UPDATE'),
  false, 'The worker has no right on the journal, balances, periods, chain heads or invoices');
select is(
  (select array_agg(column_name::text order by column_name::text) from information_schema.column_privileges
   where grantee = 'kontix_worker' and table_schema = 'public' and table_name = 'companies'),
  array['id', 'nui', 'safe_limit', 'vat_registered'],
  'Of a company the worker reads only its VAT status, its limit and its own NUI (#214), and changes nothing');

-- ---------------------------------------------------------------------------
-- Append-only and frozen, for every role
-- ---------------------------------------------------------------------------
select throws_ok($$update public.ai_decisions set grp = 'safe'$$, 'P0001', 'KX011',
  'An AI decision is never updated, not even by the database owner');
select throws_ok($$delete from public.ai_decisions$$, 'P0001', 'KX011', 'An AI decision is never deleted');
select throws_ok(
  $$update public.entry_drafts set description = 'Ndryshuar' where status = 'posted'$$,
  'P0001', 'KX010', 'A posted draft is frozen');
select throws_ok(
  $$insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, debit)
    select id, company_id, 1, 'a0000000-0000-0000-0000-000000006840', 1 from public.entry_drafts where status = 'posted' limit 1$$,
  'P0001', 'KX010', 'A posted draft gets no new lines');

-- ---------------------------------------------------------------------------
-- RLS: company B sees none of A's drafts, lines or decisions, and users write only through functions
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is(
  (select count(*)::int from public.entry_drafts) + (select count(*)::int from public.entry_draft_lines)
    + (select count(*)::int from public.ai_decisions),
  0, 'B sees none of Furra''s drafts, lines or decisions');
select throws_ok(
  $$insert into public.entry_drafts (company_id, source, entry_date, description)
    values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'manual', current_date, 'X')$$,
  '42501', null, 'A user can''t insert a draft directly: save_draft is the door');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is((select count(*)::int from public.entry_drafts), 14, 'A sees the drafts of Furra');

select * from finish();
rollback;
