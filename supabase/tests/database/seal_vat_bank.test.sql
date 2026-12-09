-- Kontix #178 follow-up: the close checklist checks the VAT return and the bank equation before a seal.
-- A VAT-registered company needs the month's return when the month has VAT lines; per bank account the
-- latest statement up to the month's end must equal the books plus the unreconciled lines up to then.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- Fixture, as the migration owner. A is admin of Furra (VAT-registered) and of Kafe (no VAT); B is admin of Market.
insert into auth.users (id, email) values
  ('5a000000-0000-0000-0000-00000000000a', 'a@seal-vat.test'),
  ('5a000000-0000-0000-0000-00000000000b', 'b@seal-vat.test');
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', '810000000', null, true, '330000000', 2026)::text, true);
select set_config('test.kafe', public.create_company('Kafe pa TVSH', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

-- January to September of both companies are sealed already.
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Muaj i mbyllur'
where company_id in (current_setting('test.furra')::uuid, current_setting('test.kafe')::uuid) and year = 2026 and month < 10;

insert into public.partners (id, company_id, name, nui, kind) values
  ('5c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', '811000001', 'customer');

-- Furra's ProCredit account on 2610, with an October statement (opening 1,000.00, one deposit of 118.00,
-- closing 1,118.00) and a November one; each statement belongs to a confirmed import.
insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('5b000000-0000-0000-0000-0000000000a1', current_setting('test.furra')::uuid,
        (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2610'), 'ProCredit');
insert into public.import_batches (id, company_id, kind, bank_account_id, file_name, status) values
  ('5d000000-0000-0000-0000-000000000010', current_setting('test.furra')::uuid, 'bank_statement', '5b000000-0000-0000-0000-0000000000a1', 'tetor.csv', 'confirmed'),
  ('5d000000-0000-0000-0000-000000000011', current_setting('test.furra')::uuid, 'bank_statement', '5b000000-0000-0000-0000-0000000000a1', 'nentor.csv', 'confirmed');
insert into public.bank_statements (id, company_id, bank_account_id, batch_id, opening_balance, closing_balance, from_date, to_date, file_sha256) values
  ('5e000000-0000-0000-0000-000000000010', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a1',
   '5d000000-0000-0000-0000-000000000010', 1000.00, 1118.00, '2026-10-01', '2026-10-31', repeat('a', 64)),
  ('5e000000-0000-0000-0000-000000000011', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a1',
   '5d000000-0000-0000-0000-000000000011', 1118.00, 1088.00, '2026-11-01', '2026-11-30', repeat('b', 64));
insert into public.bank_lines (id, company_id, bank_account_id, statement_id, row_no, booking_date, amount, reference, line_hash) values
  ('5f000000-0000-0000-0000-000000000010', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a1',
   '5e000000-0000-0000-0000-000000000010', 2, '2026-10-20', 118.00, 'SH-2026-0001', 'h10'),
  ('5f000000-0000-0000-0000-000000000011', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a1',
   '5e000000-0000-0000-0000-000000000011', 2, '2026-11-05', -30.00, 'Komision', 'h11');

-- Furra's TEB account on 2620 (the review's example): a statement 1-15 Oct closing at 1,000.00, and one
-- from 16 Oct to 15 Nov that crosses October's end, with +118.00 on 20 Oct and -30.00 on 5 Nov.
-- A third one starts after October (16 Nov - 15 Dec) and must not be taken for October.
insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('5b000000-0000-0000-0000-0000000000a2', current_setting('test.furra')::uuid,
        (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2620'), 'TEB');
insert into public.import_batches (id, company_id, kind, bank_account_id, file_name, status) values
  ('5d000000-0000-0000-0000-000000000012', current_setting('test.furra')::uuid, 'bank_statement', '5b000000-0000-0000-0000-0000000000a2', 'teb-1.csv', 'confirmed'),
  ('5d000000-0000-0000-0000-000000000013', current_setting('test.furra')::uuid, 'bank_statement', '5b000000-0000-0000-0000-0000000000a2', 'teb-2.csv', 'confirmed'),
  ('5d000000-0000-0000-0000-000000000014', current_setting('test.furra')::uuid, 'bank_statement', '5b000000-0000-0000-0000-0000000000a2', 'teb-3.csv', 'confirmed');
insert into public.bank_statements (id, company_id, bank_account_id, batch_id, opening_balance, closing_balance, from_date, to_date, file_sha256) values
  ('5e000000-0000-0000-0000-000000000012', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a2',
   '5d000000-0000-0000-0000-000000000012', 1000.00, 1000.00, '2026-10-01', '2026-10-15', repeat('c', 64)),
  ('5e000000-0000-0000-0000-000000000013', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a2',
   '5d000000-0000-0000-0000-000000000013', 1000.00, 1088.00, '2026-10-16', '2026-11-15', repeat('d', 64)),
  ('5e000000-0000-0000-0000-000000000014', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a2',
   '5d000000-0000-0000-0000-000000000014', 1088.00, 1088.00, '2026-11-16', '2026-12-15', repeat('e', 64));
insert into public.bank_lines (id, company_id, bank_account_id, statement_id, row_no, booking_date, amount, reference, line_hash) values
  ('5f000000-0000-0000-0000-000000000012', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a2',
   '5e000000-0000-0000-0000-000000000013', 2, '2026-10-20', 118.00, 'SH-2026-0002', 'h12'),
  ('5f000000-0000-0000-0000-000000000013', current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-0000000000a2',
   '5e000000-0000-0000-0000-000000000013', 3, '2026-11-05', -30.00, 'Komision', 'h13');

-- A line of Furra by account code, and October's id.
create function pg_temp.l(p_code text, p_debit text, p_credit text, p_vat text default null, p_role text default null,
                          p_partner uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'partner_id', p_partner,
    'vat_code_id', (select id from public.vat_codes where code = p_vat), 'vat_role', p_role));
$$;
create function pg_temp.month(p_company text, p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting(p_company)::uuid and year = 2026 and month = p_month;
$$;
create function pg_temp.check(p_company text, p_month int) returns jsonb language sql as $$
  select public.period_checklist(pg_temp.month(p_company, p_month));
$$;
grant execute on function pg_temp.l(text, text, text, text, text, uuid), pg_temp.month(text, int), pg_temp.check(text, int) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-00000000000a"}', true);

-- October: the bank's opening balance in the books, and a sale with 18% VAT paid into the bank.
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-01', 'Gjendja fillestare e bankës', jsonb_build_array(
  pg_temp.l('2610', '1000.00', null), pg_temp.l('3010', null, '1000.00')))$$, 'The bank''s opening 1,000.00 is in the books');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-01', 'Gjendja fillestare e TEB', jsonb_build_array(
  pg_temp.l('2620', '1000.00', null), pg_temp.l('3010', null, '1000.00')))$$, 'TEB''s opening 1,000.00 is in the books too');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-20', 'Shitje', jsonb_build_array(
  pg_temp.l('2410', '118.00', null, null, null, '5c000000-0000-0000-0000-000000000001'),
  pg_temp.l('7010', null, '100.00', 'out_18', 'base', '5c000000-0000-0000-0000-000000000001'),
  pg_temp.l('4720', null, '18.00', 'out_18', 'tax', '5c000000-0000-0000-0000-000000000001')))$$, 'A sale with 18% VAT in October');

-- ---------------------------------------------------------------------------
-- VAT
-- ---------------------------------------------------------------------------
select is((select (c ->> 'vat_required') || ' ' || (c ->> 'vat_filed') || ' ' || (c ->> 'ready') from pg_temp.check('test.furra', 10) c),
  'true false false', 'October has VAT lines and no return: the checklist isn''t ready');
select throws_ok($$select public.seal_period(pg_temp.month('test.furra', 10), 'Mbyllja e tetorit')$$,
  'P0001', 'KX009', 'October can''t be sealed before its VAT return: KX009');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-11-10', 'Shitje pa TVSH në bankë', jsonb_build_array(
  pg_temp.l('2610', '20.00', null), pg_temp.l('7010', null, '20.00')))$$, 'November has a bank entry without VAT');
select is((select (c ->> 'vat_required') from pg_temp.check('test.furra', 11) c), 'false',
  'November has lines but none with VAT: no return is needed for it');
select lives_ok($$select public.post_entry(current_setting('test.kafe')::uuid, '2026-10-05', 'Shitje', jsonb_build_array(
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.kafe')::uuid and code = '2650'), 'debit', '50.00'),
  jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.kafe')::uuid and code = '7010'), 'credit', '50.00')))$$,
  'A company without VAT posts a sale in October');
select is((select (c ->> 'vat_required') || ' ' || (c ->> 'ready') from pg_temp.check('test.kafe', 10) c), 'false true',
  'A company without VAT needs no return, and its October is ready');

select lives_ok($$select public.file_vat_return(pg_temp.month('test.furra', 10), 'EDI-2026-10-0001')$$, 'October''s VAT return is filed');
select is((select (c ->> 'vat_filed') || ' ' || (c ->> 'ready') from pg_temp.check('test.furra', 10) c), 'true true',
  'With the return filed and the bank adding up, October is ready');

-- ---------------------------------------------------------------------------
-- The bank equation as at the month's end (November's bank entry, statement and line don't count)
-- ---------------------------------------------------------------------------
select is((select (c ->> 'bank_ok') || ' ' || jsonb_array_length(c -> 'bank_issues') from pg_temp.check('test.furra', 10) c), 'true 0',
  'The deposit is not reconciled yet, but books 1,000.00 + unreconciled 118.00 = statement 1,118.00');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-25', 'Pagesë që banka nuk e ka', jsonb_build_array(
  pg_temp.l('6600', '50.00', null), pg_temp.l('2610', null, '50.00')))$$, 'A bank payment of 50.00 in the books that isn''t on the statement');
select set_config('test.oct', pg_temp.check('test.furra', 10)::text, true);
select is((select (c ->> 'bank_ok') || ' ' || (c -> 'bank_issues' -> 0 ->> 'bank_name') || ' ' || (c -> 'bank_issues' -> 0 ->> 'difference')
           from (select current_setting('test.oct')::jsonb as c) x),
  'false ProCredit 50.00', 'The checklist names the bank and the difference: 1,118.00 - 950.00 - 118.00 = 50.00');
select is((select jsonb_array_length(c -> 'bank_issues')::text || ' ' || (c -> 'bank_issues' -> 0 ->> 'bank_name')
           from (select current_setting('test.oct')::jsonb as c) x),
  '1 ProCredit', 'TEB''s statement crosses the month''s end and still adds up on 31 Oct: 1,000.00 + its October line 118.00 = books 1,000.00 + unreconciled 118.00');
select is((select (c -> 'bank_issues' -> 0 ->> 'statement_balance') || ' ' || (c -> 'bank_issues' -> 0 ->> 'books_balance')
                  || ' ' || (c -> 'bank_issues' -> 0 ->> 'unreconciled') from (select current_setting('test.oct')::jsonb as c) x),
  '1118.00 950.00 118.00', 'with the statement, the books and the unreconciled lines it compared');
select is((current_setting('test.oct')::jsonb ->> 'ready'), 'false', 'A bank that doesn''t add up keeps the month from being ready');
select throws_ok($$select public.seal_period(pg_temp.month('test.furra', 10), 'Mbyllja e tetorit')$$,
  'P0001', 'KX009', 'With the VAT filed, the bank alone blocks the seal: KX009');
select lives_ok($$select public.reverse_entry((select id from public.journal_entries where company_id = current_setting('test.furra')::uuid
  and description = 'Pagesë që banka nuk e ka'), '2026-10-26', 'Nuk u pagua')$$, 'The wrong payment is reversed in October');
select is((select (c ->> 'bank_ok') from pg_temp.check('test.furra', 10) c), 'true',
  'The bank adds up again; the November statement and its line don''t count for October');

-- ---------------------------------------------------------------------------
-- With both in order, October seals
-- ---------------------------------------------------------------------------
select is((select (c ->> 'ready') from pg_temp.check('test.furra', 10) c), 'true', 'October is ready again');
select lives_ok($$select public.seal_period(pg_temp.month('test.furra', 10), 'Mbyllja e tetorit')$$, 'October is sealed');

-- B gets nothing of it
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select pg_temp.check('test.furra', 11)$$, 'P0001', 'KX006', 'B can''t read A''s checklist: KX006');

select * from finish();
rollback;
