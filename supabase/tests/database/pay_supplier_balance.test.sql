-- Kontix #214: pay_supplier_balance pays what a supplier is owed on 4010 with no open invoice behind it
-- (an AI bill approved with "Po"), and the "Pa furnitor" amount; never more than that part, once per
-- request, not in a sealed month, and only for the company's own partners.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (view only), B admin of Market.
insert into auth.users (id, email) values
  ('5a000000-0000-0000-0000-000000000001', 'a@pay.kontix'),
  ('5a000000-0000-0000-0000-000000000002', 'b@pay.kontix'),
  ('5a000000-0000-0000-0000-000000000003', 'o@pay.kontix');

select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000002"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '5a000000-0000-0000-0000-000000000003', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

insert into public.partners (id, company_id, name, kind) values
  ('5b000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Mulliri Drini', 'supplier'),
  ('5b000000-0000-0000-0000-000000000002', current_setting('test.market')::uuid, 'Furnitori i Marketit', 'supplier'),
  ('5b000000-0000-0000-0000-000000000003', current_setting('test.furra')::uuid, 'Hotel Bjeshka', 'both');

create function pg_temp.acc(p_company text, p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting(p_company)::uuid and a.code = p_code;
$$;
-- A's 4010 balance of a partner (or of the lines without one), credit minus debit.
create function pg_temp.owed(p_partner uuid) returns text language sql as $$
  select coalesce(sum(l.credit - l.debit), 0)::numeric(18,2)::text from public.journal_lines l
  where l.company_id = current_setting('test.furra')::uuid and l.account_id = pg_temp.acc('test.furra', '4010')
    and l.partner_id is not distinct from p_partner;
$$;
create function pg_temp.entry_lines(p_request uuid) returns text language sql as $$
  select string_agg(a.code || ':' || l.debit || '/' || l.credit || ':' || coalesce(p.name, '-'), ',' order by l.line_no)
  from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
  join public.accounts a on a.id = l.account_id left join public.partners p on p.id = l.partner_id
  where e.source = 'payment' and e.source_id = p_request;
$$;
-- What supplier_unbilled_balances shows, as name:amount ('-' for no supplier).
create function pg_temp.unbilled() returns text language sql as $$
  select coalesce(string_agg(coalesce(p.name, '-') || ':' || u.amount, ',' order by coalesce(p.name, '-')), '')
  from public.supplier_unbilled_balances(current_setting('test.furra')::uuid) u left join public.partners p on p.id = u.partner_id;
$$;
grant execute on function pg_temp.acc(text, text), pg_temp.owed(uuid), pg_temp.entry_lines(uuid), pg_temp.unbilled() to authenticated;

-- What A owes: an approved AI bill of 118.00 for Mulliri Drini with no invoice (as post_draft books it),
-- an old AI bill of 70.00 with no supplier, and an invoice F-77 of 59.00 (50.00 + 18%) still open.
-- Hotel Bjeshka is both: A owes it an AI bill of 50.00 and it owes A an open sale of 23.60.
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000001"}', true);
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-05', 'Fatura e AI-së · Mulliri Drini', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '6010'), 'debit', '118.00'),
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '4010'), 'credit', '118.00', 'partner_id', '5b000000-0000-0000-0000-000000000001')));
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-06', 'Fatura e vjetër e AI-së', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '6010'), 'debit', '70.00'),
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '4010'), 'credit', '70.00')));
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-07', 'Fatura e AI-së · Hotel Bjeshka', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '6010'), 'debit', '50.00'),
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '4010'), 'credit', '50.00', 'partner_id', '5b000000-0000-0000-0000-000000000003')));
select set_config('request.jwt.claims', '', true);
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('5c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'purchase',
   '5b000000-0000-0000-0000-000000000001', 'F-77', '2026-10-10'),
  ('5c000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'sales',
   '5b000000-0000-0000-0000-000000000003', 'draft-hotel', '2026-10-10');
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
values ('5c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 1, 'Miell', 1, 50.00,
  (select r.id from public.vat_rates r where r.code = 'standard'), pg_temp.acc('test.furra', '6010'), 0, 0),
  ('5c000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 1, 'Bukë', 1, 20.00,
  (select r.id from public.vat_rates r where r.code = 'standard'), pg_temp.acc('test.furra', '7010'), 0, 0);
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000001"}', true);
select public.post_invoice('5c000000-0000-0000-0000-000000000001');
select public.post_invoice('5c000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.pay_supplier_balance(uuid, uuid, numeric, date, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.pay_supplier_balance(uuid, uuid, numeric, date, text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.pay_supplier_balance(uuid, uuid, numeric, date, text, uuid)', 'execute'),
  'Signed-in users may call pay_supplier_balance; anon and service_role may not');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000003"}', true);
select is(pg_temp.unbilled(), '-:70.00,Hotel Bjeshka:50.00,Mulliri Drini:118.00',
  'The owner reads what is owed with no open invoice: 70.00 with no supplier, Hotel Bjeshka 50.00 (its open sale doesn''t count), Mulliri Drini 118.00 (F-77 left out)');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 10, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000001')$$,
  'P0001', 'KX006', 'The owner (view only) can''t pay: KX006');
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000002"}', true);
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 10, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000002')$$,
  'P0001', 'KX006', 'B can''t pay for A''s company: KX006');
select is(pg_temp.unbilled(), '', 'B reads none of A''s amounts');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.market')::uuid, '5b000000-0000-0000-0000-000000000001', 10, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000003')$$,
  'P0001', 'KX006', 'B can''t pay A''s supplier from his own company either: KX006');

select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000001"}', true);
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000002', 10, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000004')$$,
  'P0001', 'KX006', 'A can''t pay a partner of another company: KX006');

-- ---------------------------------------------------------------------------
-- The cap: 118.00 + 59.00 owed to Mulliri Drini, of which F-77 covers 59.00, so 118.00 is payable here
-- ---------------------------------------------------------------------------
select is(pg_temp.owed('5b000000-0000-0000-0000-000000000001'), '177.00', 'Mulliri Drini is owed 177.00 on 4010: 118.00 with no invoice and F-77''s 59.00');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 118.01, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000005')$$,
  'P0001', 'KX007', 'Not a cent more than the part no invoice covers: 118.01 is KX007');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 177.00, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000006')$$,
  'P0001', 'KX007', 'and not F-77''s part: the whole 177.00 is KX007');

select lives_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 100.00, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000007')$$,
  'A pays 100.00 of it from the bank');
select is(pg_temp.entry_lines('5d000000-0000-0000-0000-000000000007'), '4010:100.00/0.00:Mulliri Drini,2610:0.00/100.00:Mulliri Drini',
  'One entry: debit 4010 and credit the bank, the supplier on both lines');
select is((select e.description || ' · ' || e.entry_date from public.journal_entries e where e.source = 'payment' and e.source_id = '5d000000-0000-0000-0000-000000000007'),
  'Pagesë e borxhit · Mulliri Drini · 2026-10-20', 'Described as a payment of the debt, on the day it was paid');

-- An exact retry posts nothing: the ledger's request id answers KX010.
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 100.00, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000007')$$,
  'P0001', 'KX010', 'The same request again: KX010');
select is((select count(*)::int from public.journal_entries e where e.source = 'payment' and e.source_id = '5d000000-0000-0000-0000-000000000007'), 1,
  'and it was posted once');

select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 18.01, '2026-10-21', 'cash', '5d000000-0000-0000-0000-000000000008')$$,
  'P0001', 'KX007', 'After 100.00, only 18.00 is left: 18.01 is KX007');
select lives_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 18.00, '2026-10-21', 'cash', '5d000000-0000-0000-0000-000000000009')$$,
  'A pays the last 18.00 in cash');
select is(pg_temp.entry_lines('5d000000-0000-0000-0000-000000000009'), '4010:18.00/0.00:Mulliri Drini,2650:0.00/18.00:Mulliri Drini',
  'Cash credits the cash account');
select is(pg_temp.owed('5b000000-0000-0000-0000-000000000001'), '59.00', 'What is left on 4010 is F-77''s 59.00');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 0.01, '2026-10-22', 'bank', '5d000000-0000-0000-0000-00000000000a')$$,
  'P0001', 'KX007', 'Nothing more without an invoice: 0.01 is KX007');
select lives_ok($$select public.record_payment('5c000000-0000-0000-0000-000000000001', 59.00, '2026-10-22', 'bank', '5d000000-0000-0000-0000-00000000000b')$$,
  'F-77 is still paid with record_payment');
select is(pg_temp.owed('5b000000-0000-0000-0000-000000000001'), '0.00', 'and Mulliri Drini''s 4010 is zero');

select lives_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000003', 50.00, '2026-10-20', 'bank', '5d000000-0000-0000-0000-000000000012')$$,
  'Hotel Bjeshka''s 50.00 is paid in full: what it owes A on a sale doesn''t lower what A owes it');
select is(pg_temp.unbilled(), '-:70.00', 'Only the 70.00 with no supplier is left to pay this way');

-- ---------------------------------------------------------------------------
-- "Pa furnitor": the 4010 lines with no supplier
-- ---------------------------------------------------------------------------
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, null, 70.01, '2026-10-20', 'bank', '5d000000-0000-0000-0000-00000000000c')$$,
  'P0001', 'KX007', 'Pa furnitor: not more than the 70.00 with no supplier');
select lives_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, null, 70.00, '2026-10-20', 'bank', '5d000000-0000-0000-0000-00000000000d')$$,
  'A pays the 70.00 with no supplier');
select is(pg_temp.entry_lines('5d000000-0000-0000-0000-00000000000d') || ' · ' || pg_temp.owed(null),
  '4010:70.00/0.00:-,2610:0.00/70.00:- · 0.00', 'with no partner on the lines, and nothing is left without a supplier');

-- ---------------------------------------------------------------------------
-- Refusals
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"sub":"5a000000-0000-0000-0000-000000000001"}', true);
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-25', 'Fatura e AI-së · Mulliri Drini', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '6010'), 'debit', '40.00'),
  jsonb_build_object('account_id', pg_temp.acc('test.furra', '4010'), 'credit', '40.00', 'partner_id', '5b000000-0000-0000-0000-000000000001')));
set local role authenticated;
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 40.00, '2026-09-30', 'bank', '5d000000-0000-0000-0000-00000000000e')$$,
  'P0001', 'KX004', 'A payment dated in sealed September: KX004');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 40.00, '2026-10-26', 'card', '5d000000-0000-0000-0000-00000000000f')$$,
  'P0001', 'KX007', 'An unknown method: KX007');
select is((select count(*)::int from public.journal_entries e where e.source = 'payment' and e.source_id in (
    '5d000000-0000-0000-0000-00000000000e', '5d000000-0000-0000-0000-00000000000f')), 0,
  'and the refused payments posted nothing');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 40.00, '2026-10-26', 'bank', null)$$,
  'P0001', 'KX007', 'No request id: KX007');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 10.005, '2026-10-26', 'bank', '5d000000-0000-0000-0000-000000000010')$$,
  'P0001', 'KX007', 'Three decimals: KX007');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, '5b000000-0000-0000-0000-000000000001', 'NaN'::numeric, '2026-10-26', 'bank', '5d000000-0000-0000-0000-000000000011')$$,
  'P0001', 'KX007', 'NaN: KX007');

select * from finish();
rollback;
