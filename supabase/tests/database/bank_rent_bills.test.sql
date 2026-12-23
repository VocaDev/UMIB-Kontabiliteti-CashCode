-- Kontix #330: a rent bill approved from a document, with its 9% tax held back, is paid with what is left of it.
-- The bank suggests that payment and links it; the whole bill's amount no longer fits; after a Storno of the tax it does.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values ('71000000-0000-0000-0000-000000000001', 'a@rentbill.kontix');
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000001"}', true);
select set_config('test.a', public.create_company('Rrjeta e Re', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

create function pg_temp.acct(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.a')::uuid and a.code = p_code;
$$;
create function pg_temp.line(p_n int) returns uuid language sql as $$ select ('72000000-0000-0000-0000-00000000000' || p_n)::uuid $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('73000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, pg_temp.acct('2610'), 'ProCredit');
insert into public.partners (id, company_id, name, nui, kind) values
  ('74000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'Prona e Qytetit', '811000009', 'supplier');

-- The bill Q-10/2026: 500.00 + VAT 90.00, read by the AI and approved below
insert into public.entry_drafts (id, company_id, source, entry_date, description, partner_id, grp, ai_fields)
values ('75000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'ai', '2026-10-02', 'Prona e Qytetit Q-10/2026',
  '74000000-0000-0000-0000-000000000001', 'decide', '{"fields":{"document_number":"Q-10/2026","supplier_name":"Prona e Qytetit"}}');
insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, vat_code_id, vat_role)
select '75000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, v.n, pg_temp.acct(v.code),
  '74000000-0000-0000-0000-000000000001', v.debit, v.credit,
  case when v.role is not null then (select c.id from public.vat_codes c where c.code = 'in_18') end, v.role
from (values (1, '6020', 500.00, 0, 'base'), (2, '4710', 90.00, 0, 'tax'), (3, '4010', 0, 590.00, null)) as v (n, code, debit, credit, role);

insert into public.import_batches (id, company_id, kind, bank_account_id, file_name, status)
values ('76000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'bank_statement',
  '73000000-0000-0000-0000-000000000001', 'tetor.csv', 'confirmed');
insert into public.bank_statements (id, company_id, bank_account_id, batch_id, opening_balance, closing_balance, from_date, to_date, file_sha256)
values ('77000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, '73000000-0000-0000-0000-000000000001',
  '76000000-0000-0000-0000-000000000001', 8000.00, 6865.00, '2026-10-01', '2026-10-31', repeat('b', 64));
insert into public.bank_lines (id, company_id, bank_account_id, statement_id, row_no, booking_date, amount, reference, counterparty, line_hash)
select pg_temp.line(n), current_setting('test.a')::uuid, '73000000-0000-0000-0000-000000000001',
  '77000000-0000-0000-0000-000000000001', n, d::date, a, 'Qira tetor Q-10/2026', 'Prona e Qytetit', 'r' || n
from (values (1, '2026-10-02', -545.00), (2, '2026-10-03', -590.00)) as v (n, d, a);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"71000000-0000-0000-0000-000000000001"}', true);
select set_config('test.bill', public.post_draft('75000000-0000-0000-0000-000000000001')::text, true);

create function pg_temp.found(p_n int) returns text language sql as $$
  select string_agg(s.grp || '/' || s.kind || '/' || s.document_no, ',' order by s.document_no)
  from public.suggest_bank_matches('73000000-0000-0000-0000-000000000001') s where s.bank_line_id = pg_temp.line(p_n);
$$;

select ok(not has_function_privilege('anon', 'public.rent_tax_held(uuid)', 'execute'), 'Not for visitors');
select is(public.rent_tax_held(current_setting('test.bill')::uuid), 0.00, 'Nothing is held back yet');
select is(pg_temp.found(1), null, 'Before the answer 545.00 is not the bill''s amount');
select is(pg_temp.found(2), 'safe/bill/Q-10/2026', 'and 590.00 is');

select set_config('test.d', public.post_rent_tax(current_setting('test.bill')::uuid, 'withheld')::text, true);
select is(public.rent_tax_held(current_setting('test.bill')::uuid), 45.00, '9% of 500.00 is held back');
select is(pg_temp.found(1), 'safe/bill/Q-10/2026', 'Now 545.00 pays the bill');
select is(pg_temp.found(2), null, 'and 590.00 is too much');
select throws_ok($$select public.reconcile_bank_line(pg_temp.line(2), null, current_setting('test.bill')::uuid)$$,
  'P0001', 'KX007', 'The whole bill can''t be paid any more: KX007');

-- The tax is reversed and answered again: the amount follows
select public.reverse_entry((select tax_entry_id from public.rent_tax_decisions where id = current_setting('test.d')::uuid), '2026-10-02', 'gabim');
select is(pg_temp.found(2), 'safe/bill/Q-10/2026', 'After the Storno of the tax the whole bill is owed again');
select public.post_rent_tax(current_setting('test.bill')::uuid, 'withheld');

select is(public.reconcile_bank_line(pg_temp.line(1), null, current_setting('test.bill')::uuid) ->> 'posted', 'true', 'The rest is paid from the bank line');
select is((select count(*)::int from public.supplier_unbilled_balances(current_setting('test.a')::uuid)), 0, 'The landlord is owed nothing more');
select is((select sum(l.credit - l.debit) from public.journal_lines l where l.account_id = pg_temp.acct('4220')), 45.00, 'ATK is still owed 45.00');
select is(public.verify_chain(current_setting('test.a')::uuid), null::bigint, 'The chain is whole');

select * from finish();
rollback;
