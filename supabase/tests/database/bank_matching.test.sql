-- Kontix #179: suggest_bank_matches proposes by the rules (exact amount, the date within 3 days, then
-- the invoice number or the NUI); reconcile_bank_line confirms once, posting only through the ledger;
-- bank_reconciliation ends at zero when every statement line is reconciled. A can't touch B's bank.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (view only), B admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Mbyllur'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

create function pg_temp.acct(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = p_code;
$$;
insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('ba000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, pg_temp.acct('2610'), 'ProCredit');
insert into public.partners (id, company_id, name, nui, kind) values
  ('c0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', '811000001', 'customer'),
  ('c0000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Mulliri Drini', '811000002', 'supplier');

-- A sale of 118.00 on 20 Oct, a purchase of 59.00 on 21 Oct, a sale of 23.60 on 1 Oct, a sale of 236.00 on 26 Oct
create temp table inv (key text primary key, id uuid not null default gen_random_uuid());
insert into inv (key) values ('sale'), ('buy'), ('early'), ('later');
grant select on inv to authenticated;
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
select i.id, current_setting('test.furra')::uuid, d.kind, d.partner::uuid, d.number, d.issued::date
from inv i join (values
  ('sale',  'sales',    'c0000000-0000-0000-0000-000000000001', 'draft-1', '2026-10-20'),
  ('buy',   'purchase', 'c0000000-0000-0000-0000-000000000002', 'F-77',    '2026-10-21'),
  ('early', 'sales',    'c0000000-0000-0000-0000-000000000001', 'draft-2', '2026-10-01'),
  ('later', 'sales',    'c0000000-0000-0000-0000-000000000001', 'draft-3', '2026-10-26')) as d (key, kind, partner, number, issued)
on d.key = i.key;
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select i.id, current_setting('test.furra')::uuid, 1, 'Mall', 1, l.price, (select r.id from public.vat_rates r where r.code = 'standard'),
  pg_temp.acct(l.account), 0, 0
from inv i join (values ('sale', 100.00, '7010'), ('buy', 50.00, '6010'), ('early', 20.00, '7010'), ('later', 200.00, '7010')) as l (key, price, account) on l.key = i.key;

-- The statement: opening 1000.00, six lines, closing 1238.09
insert into public.import_batches (id, company_id, kind, bank_account_id, file_name, status)
values ('b0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'bank_statement',
  'ba000000-0000-0000-0000-000000000001', 'tetor.csv', 'confirmed');
insert into public.bank_statements (id, company_id, bank_account_id, batch_id, opening_balance, closing_balance, from_date, to_date, file_sha256)
values ('5a000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'ba000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000001', 1000.00, 1238.09, '2026-10-01', '2026-10-31', repeat('a', 64));
insert into public.bank_lines (id, company_id, bank_account_id, statement_id, row_no, booking_date, amount, reference, counterparty, line_hash)
select ('1e000000-0000-0000-0000-00000000000' || n)::uuid, current_setting('test.furra')::uuid,
  'ba000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-000000000001', n, d::date, a, r, c, 'h' || n
from (values
  (1, '2026-10-22',  118.00, 'Pagesa e SH-2026-0001', 'HOTEL BJESHKA'),  -- the sale, with its number
  (2, '2026-10-23',  -59.00, 'Pagese',                'Mulliri'),        -- the purchase, no reference
  (3, '2026-10-31',   -2.50, 'Komision bankar',       null),             -- a bank charge
  (4, '2026-10-25',   40.00, 'Depozitë',              null),             -- the deposit A typed by hand
  (5, '2026-10-22',  117.99, 'Pagesa',                'HOTEL BJESHKA'),  -- one cent off the sale
  (6, '2026-10-28',   23.60, 'Pagesa 811000001',      null)              -- the early sale, outside its window
) as x (n, d, a, r, c);
grant execute on function pg_temp.acct(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select public.post_invoice((select id from inv where key = k)) from unnest(array['sale', 'buy', 'early', 'later']) with ordinality as u(k, n) order by n;
select set_config('test.opening', public.post_entry(current_setting('test.furra')::uuid, '2026-10-01', 'Gjendja fillestare',
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.acct('2610'), 'debit', '1000.00'),
                    jsonb_build_object('account_id', pg_temp.acct('3010'), 'credit', '1000.00')))::text, true);
select set_config('test.deposit', public.post_entry(current_setting('test.furra')::uuid, '2026-10-24', 'Depozitë e xhiros',
  jsonb_build_array(jsonb_build_object('account_id', pg_temp.acct('2610'), 'debit', '40.00'),
                    jsonb_build_object('account_id', pg_temp.acct('7010'), 'credit', '40.00')))::text, true);

create function pg_temp.line(p_n int) returns uuid language sql as $$ select ('1e000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
create function pg_temp.open_of(p_key text) returns text language sql as $$
  select o.amount_open::text from public.invoice_open_amounts o where o.invoice_id = (select id from inv where key = p_key);
$$;
create temp table s as select * from public.suggest_bank_matches('ba000000-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.reconcile_bank_line(uuid, uuid, uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.suggest_bank_matches(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.reconcile_bank_line(uuid, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.reconcile_bank_line(uuid, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.suggest_bank_matches(uuid)', 'execute'),
  'Signed-in users may call the two functions; anon and service_role may not');
select ok(has_table_privilege('authenticated', 'public.bank_matches', 'select')
  and not has_table_privilege('authenticated', 'public.bank_matches', 'insert')
  and not has_table_privilege('authenticated', 'public.bank_lines', 'update')
  and not has_table_privilege('anon', 'public.bank_reconciliation', 'select'),
  'Users read matches but never write them or change a bank line');

-- ---------------------------------------------------------------------------
-- The rules
-- ---------------------------------------------------------------------------
select is((select s.grp || '/' || s.kind || '/' || s.document_no || '/' || s.reason from s where s.bank_line_id = pg_temp.line(1)),
  'safe/invoice/SH-2026-0001/amount_date_reference', 'Line 1: the exact amount, the date and the invoice number: safe');
select is((select s.grp || '/' || s.document_no || '/' || s.reason from s where s.bank_line_id = pg_temp.line(2)),
  'decide/F-77/amount_date', 'Line 2: the amount and the date, no reference: decide');
select is((select s.grp || '/' || s.kind || '/' || s.entry_id from s where s.bank_line_id = pg_temp.line(4)),
  'decide/entry/' || current_setting('test.deposit'), 'Line 4: the deposit already in the books, a day apart');
select is((select count(*)::int from s where s.bank_line_id in (pg_temp.line(3), pg_temp.line(5), pg_temp.line(6))), 0,
  'No suggestion for the bank charge, the amount one cent off, or the sale paid outside its window');
select is((select count(*)::int from s), 3, 'Three suggestions in all');

-- ---------------------------------------------------------------------------
-- Other companies and roles
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select * from public.suggest_bank_matches('ba000000-0000-0000-0000-000000000001')$$,
  'P0001', 'KX006', 'B can''t read the suggestions of A''s bank: KX006');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1), (select id from inv where key = 'sale'))$$,
  'P0001', 'KX006', 'B can''t reconcile A''s bank line: KX006');
select is((select count(*)::int from public.bank_reconciliation where company_id = current_setting('test.furra')::uuid), 0,
  'B sees nothing of A''s bank');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select is((select count(*)::int from public.suggest_bank_matches('ba000000-0000-0000-0000-000000000001')), 3,
  'The owner reads the suggestions');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1), (select id from inv where key = 'sale'))$$,
  'P0001', 'KX006', 'The owner (view only) can''t reconcile: KX006');

-- ---------------------------------------------------------------------------
-- A confirms
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1))$$, 'P0001', 'KX007', 'No target: KX007');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1), (select id from inv where key = 'sale'), current_setting('test.deposit')::uuid)$$,
  'P0001', 'KX007', 'Two targets: KX007');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(2), (select id from inv where key = 'sale'))$$,
  'P0001', 'KX007', 'Money out against a sale: KX007');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1), (select id from inv where key = 'later'))$$,
  'P0001', 'KX007', 'A line dated before the invoice (22 Oct, the invoice 26 Oct): KX007');

select is(public.reconcile_bank_line(pg_temp.line(1), (select id from inv where key = 'sale')) ->> 'posted', 'true',
  'Line 1 pays the sale; an entry is posted');
select is(pg_temp.open_of('sale'), '0.00', 'The sale is closed');
select is((select string_agg(a.code || ':' || l.debit || '/' || l.credit || ':' || (l.partner_id is not null), ',' order by l.line_no)
           from public.journal_entries e join public.journal_lines l on l.entry_id = e.id join public.accounts a on a.id = l.account_id
           where e.source = 'bank' and e.source_id = pg_temp.line(1)),
  '2610:118.00/0.00:true,2410:0.00/118.00:true', 'Bank up, receivable down, both lines with the customer');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1), (select id from inv where key = 'sale'))$$,
  'P0001', 'KX010', 'The same line twice: KX010');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(5), (select id from inv where key = 'sale'))$$,
  'P0001', 'KX007', 'A line against an invoice with nothing open: KX007');

select lives_ok($$select public.reconcile_bank_line(pg_temp.line(2), (select id from inv where key = 'buy'))$$,
  'Line 2 pays the purchase');
select is(pg_temp.open_of('buy'), '0.00', 'The purchase is closed');
select is(public.reconcile_bank_line(pg_temp.line(4), null, current_setting('test.deposit')::uuid) ->> 'posted', 'false',
  'Line 4 links to the deposit already posted; nothing new is posted');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(6), null, current_setting('test.deposit')::uuid)$$,
  'P0001', 'KX010', 'An entry already linked to a line: KX010');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(6), null, current_setting('test.opening')::uuid)$$,
  'P0001', 'KX007', 'An entry with another amount on the bank: KX007');
select lives_ok($$select public.reconcile_bank_line(pg_temp.line(6), (select id from inv where key = 'early'))$$,
  'Line 6 pays the early sale, picked by hand outside the rules');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(3), null, null, pg_temp.acct('2610'))$$,
  'P0001', 'KX007', 'The bank''s own account as the other side: KX007');
select lives_ok($$select public.reconcile_bank_line(pg_temp.line(3), null, null, pg_temp.acct('6810'))$$,
  'Line 3 is posted as a bank charge');
select is((select string_agg(a.code || ':' || l.debit || '/' || l.credit, ',' order by l.line_no)
           from public.journal_entries e join public.journal_lines l on l.entry_id = e.id join public.accounts a on a.id = l.account_id
           where e.source = 'bank' and e.source_id = pg_temp.line(3)),
  '6810:2.50/0.00,2610:0.00/2.50', 'Bank charges up, bank down');
select lives_ok($$select public.reconcile_bank_line(pg_temp.line(5), null, null, pg_temp.acct('7090'))$$,
  'Line 5 is posted as other income');

-- ---------------------------------------------------------------------------
-- Books + unreconciled = bank
-- ---------------------------------------------------------------------------
select is((select r.books_balance || '/' || r.unreconciled || '/' || r.statement_balance || '/' || r.difference
           from public.bank_reconciliation r where r.bank_account_id = 'ba000000-0000-0000-0000-000000000001'),
  '1238.09/0.00/1238.09/0.00', 'Every line reconciled: the books equal the statement, difference 0.00');
select is((select count(*)::int from public.suggest_bank_matches('ba000000-0000-0000-0000-000000000001')), 0,
  'Nothing left to suggest');

reset role;
insert into public.bank_lines (id, company_id, bank_account_id, booking_date, amount, reference, line_hash)
values (pg_temp.line(7), current_setting('test.furra')::uuid, 'ba000000-0000-0000-0000-000000000001', '2026-09-30', -1.00, 'Komision', 'h7');
set local role authenticated;
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(7), null, null, pg_temp.acct('6810'))$$,
  'P0001', 'KX004', 'A line dated in a sealed month can''t be posted: KX004');

-- A Storno on the bank is never linked: it cancels its original in the books
select set_config('test.storno', public.reverse_entry(current_setting('test.opening')::uuid, '2026-10-31', 'Gabim')::text, true);
reset role;
insert into public.bank_lines (id, company_id, bank_account_id, booking_date, amount, reference, line_hash)
values (pg_temp.line(8), current_setting('test.furra')::uuid, 'ba000000-0000-0000-0000-000000000001', '2026-10-31', -1000.00, 'Kthim', 'h8');
set local role authenticated;
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(8), null, current_setting('test.storno')::uuid)$$,
  'P0001', 'KX007', 'Linking a Storno entry: KX007');

reset role;
select throws_ok(
  $$insert into public.bank_matches (company_id, bank_line_id, entry_id, posted, amount)
    values (current_setting('test.furra')::uuid, pg_temp.line(7), current_setting('test.deposit')::uuid, false, -1)$$,
  '23505', null, 'One entry is linked to one bank line only, even at the same time: the unique index');
select throws_ok($$update public.bank_matches set amount = 1$$, 'P0001', 'KX011', 'Matches are append-only');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

-- Company separation of the rows (#190): B gets nothing of A's matches, bank lines or statements
set local role authenticated;
select ok((select count(*) from public.bank_matches where company_id = current_setting('test.furra')::uuid) > 0
  and (select count(*) from public.bank_lines where company_id = current_setting('test.furra')::uuid) > 0
  and (select count(*) from public.bank_statements where company_id = current_setting('test.furra')::uuid) > 0,
  'A reads its matches, bank lines and statements');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is((select count(*)::int from public.bank_matches where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.bank_lines where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.bank_statements where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s matches, bank lines or statements');

select * from finish();
rollback;
