-- Kontix #237: a bill with the line's amount and its number in the line's text is always suggested, whatever
-- the days since it was due, with or without an invoice row, and wherever the statement writes the number.
-- reconcile_bank_line pays a bill that has no invoice row, never more than the supplier is still owed.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- A is admin of Furra, B admin of Market
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

create function pg_temp.acct(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = p_code;
$$;
create function pg_temp.line(p_n int) returns uuid language sql as $$ select ('1e000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
grant execute on function pg_temp.acct(text), pg_temp.line(int) to authenticated;

insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('ba000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, pg_temp.acct('2610'), 'ProCredit');
insert into public.partners (id, company_id, name, nui, kind) values
  ('c0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'KESCO', '811000001', 'supplier'),
  ('c0000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Uji Bjeshka', null, 'supplier');

-- K-777 (59.00, 1 Oct, no due date) and K-77 (59.00, 5 Oct): invoice rows
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
select v.id::uuid, current_setting('test.furra')::uuid, 'purchase', 'c0000000-0000-0000-0000-000000000001', v.number, v.issued::date
from (values ('d0000000-0000-0000-0000-000000000001', 'K-777', '2026-10-01'),
             ('d0000000-0000-0000-0000-000000000002', 'K-77', '2026-10-05')) as v (id, number, issued);
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select i.id, i.company_id, 1, 'Rryma', 1, 50.00, (select r.id from public.vat_rates r where r.code = 'standard'), pg_temp.acct('6010'), 0, 0
from public.invoices i where i.company_id = current_setting('test.furra')::uuid;

-- U-9/26 (30.00, 2 Oct): read from a document by the AI and approved, so it has no invoice row. On the draft it
-- owes 4010, like every bill that isn't paid at once.
insert into public.entry_drafts (id, company_id, source, entry_date, description, partner_id, grp, ai_fields)
values ('e0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'ai', '2026-10-02', 'Uji Bjeshka U-9/26',
  'c0000000-0000-0000-0000-000000000002', 'decide', '{"fields":{"document_number":"U-9/26","supplier_name":"Uji Bjeshka"}}');
insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit)
values ('e0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 1, pg_temp.acct('6010'), null, 30.00, 0),
       ('e0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 2, pg_temp.acct('4010'),
        'c0000000-0000-0000-0000-000000000002', 0, 30.00);

-- The statement. The numbers of lines 1 and 2 are only in its description, as many banks write them.
insert into public.import_batches (id, company_id, kind, bank_account_id, file_name, status)
values ('b0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'bank_statement',
  'ba000000-0000-0000-0000-000000000001', 'tetor.csv', 'confirmed');
insert into public.import_rows (batch_id, company_id, row_no, fields)
select 'b0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, n, jsonb_build_object('description', d)
from (values (1, 'Pagesë fature K-777'), (2, 'Fatura U-9/26 uji'), (3, 'Pagesë'), (4, 'Kthim U-9/26'), (5, 'Fatura U-9/26 përsëri')) as v (n, d);
insert into public.bank_statements (id, company_id, bank_account_id, batch_id, opening_balance, closing_balance, from_date, to_date, file_sha256)
values ('5a000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'ba000000-0000-0000-0000-000000000001',
  'b0000000-0000-0000-0000-000000000001', 1000.00, 822.00, '2026-10-01', '2026-10-31', repeat('a', 64));
insert into public.bank_lines (id, company_id, bank_account_id, statement_id, row_no, booking_date, amount, reference, counterparty, line_hash)
select pg_temp.line(n), current_setting('test.furra')::uuid, 'ba000000-0000-0000-0000-000000000001',
  '5a000000-0000-0000-0000-000000000001', n, d::date, a, r, c, 'h' || n
from (values (1, '2026-10-28', -59.00, 'REF-1', 'KESCO'), (2, '2026-10-28', -30.00, null, null),
             (3, '2026-10-28', -59.00, 'REF-3', 'KESCO'), (4, '2026-10-28', 30.00, null, null),
             (5, '2026-10-29', -30.00, null, null)) as v (n, d, a, r, c);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select public.post_invoice(id) from (select i.id from public.invoices i where i.company_id = current_setting('test.furra')::uuid order by i.number) x;
select set_config('test.bill', public.post_draft('e0000000-0000-0000-0000-000000000001')::text, true);

create function pg_temp.found(p_n int) returns text language sql as $$
  select string_agg(s.grp || '/' || s.kind || '/' || s.document_no || '/' || s.reason, ',' order by s.document_no)
  from public.suggest_bank_matches('ba000000-0000-0000-0000-000000000001') s where s.bank_line_id = pg_temp.line(p_n);
$$;

-- ---------------------------------------------------------------------------
-- What is suggested
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.bank_number_pattern(text)', 'execute')
  and not has_function_privilege('anon', 'public.bank_number_pattern(text)', 'execute'), 'The number pattern is for the ledger only');
select is(pg_temp.found(1), 'decide/invoice/K-777/amount_reference',
  'K-777, 27 days later and with its number only in the description: suggested, and K-77 is not');
select is(pg_temp.found(2), 'decide/bill/U-9/26/amount_reference', 'A bill approved from a document, with no invoice row: suggested');
select is(pg_temp.found(3), null, 'The same amount late, without a number: nothing');
select is(pg_temp.found(4), null, 'Money in never pays a bill');
select is((select s.entry_id::text from public.suggest_bank_matches('ba000000-0000-0000-0000-000000000001') s
           where s.bank_line_id = pg_temp.line(2)), current_setting('test.bill'), 'The suggestion names the entry of the bill');

-- ---------------------------------------------------------------------------
-- Confirming a bill with no invoice row
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(2), null, current_setting('test.bill')::uuid)$$,
  'P0001', 'KX006', 'B can''t pay A''s bill: KX006');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(4), null, current_setting('test.bill')::uuid)$$,
  'P0001', 'KX007', 'Money in against a bill: KX007');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(1), null, current_setting('test.bill')::uuid)$$,
  'P0001', 'KX007', 'Another amount than the bill''s: KX007');
select is(public.reconcile_bank_line(pg_temp.line(2), null, current_setting('test.bill')::uuid) ->> 'posted', 'true', 'The bill is paid; an entry is posted');
select is((select string_agg(a.code || ':' || l.debit || '/' || l.credit || ':' || p.name, ',' order by l.line_no) || ' ' || min(e.description)
           from public.journal_entries e join public.journal_lines l on l.entry_id = e.id join public.accounts a on a.id = l.account_id
           join public.partners p on p.id = l.partner_id where e.source = 'bank' and e.source_id = pg_temp.line(2)),
  '4010:30.00/0.00:Uji Bjeshka,2610:0.00/30.00:Uji Bjeshka Pagesë e U-9/26 · Uji Bjeshka (banka)', 'Payables down with the supplier, bank down');
select is((select count(*)::int from public.supplier_unbilled_balances(current_setting('test.furra')::uuid)
           where partner_id = 'c0000000-0000-0000-0000-000000000002'), 0, 'Nothing is owed to the supplier any more');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(2), null, current_setting('test.bill')::uuid)$$,
  'P0001', 'KX010', 'The same line twice: KX010');
select is(pg_temp.found(5), null, 'A paid bill isn''t suggested again');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(5), null, current_setting('test.bill')::uuid)$$,
  'P0001', 'KX007', 'A second line for the paid bill: KX007');
select lives_ok($$select public.reconcile_bank_line(pg_temp.line(1), 'd0000000-0000-0000-0000-000000000001')$$, 'K-777 is paid from its line');
select is((select o.amount_open::text from public.invoice_open_amounts o where o.number = 'K-777'
           and o.company_id = current_setting('test.furra')::uuid), '0.00', 'and is closed');
select is((select string_agg(m.posted::text || coalesce('/' || (select i.number from public.invoices i where i.id = m.invoice_id), ''), ',' order by m.amount)
           from public.bank_matches m where m.company_id = current_setting('test.furra')::uuid), 'true/K-777,true', 'Two matches kept');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain is whole');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.market')::uuid), 0, 'Market''s books are untouched');

select * from finish();
rollback;
