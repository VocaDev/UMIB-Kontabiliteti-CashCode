-- Kontix #219: open_partner_balances adds up to the ledger accounts; collect_customer_balance collects a debt
-- with no invoice and pay_payroll_balance pays wages, wage tax and pension; never more than is owed, once per
-- request, not in a sealed month, and only for the company's own admin or accountant.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- A is admin of Furra, O its owner (view only), B admin of Market.
insert into auth.users (id, email) values
  ('6a000000-0000-0000-0000-000000000001', 'a@open.kontix'),
  ('6a000000-0000-0000-0000-000000000002', 'b@open.kontix'),
  ('6a000000-0000-0000-0000-000000000003', 'o@open.kontix');
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000002"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '6a000000-0000-0000-0000-000000000003', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;
insert into public.partners (id, company_id, name, kind) values
  ('6b000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', 'customer'),
  ('6b000000-0000-0000-0000-000000000002', current_setting('test.market')::uuid, 'Klienti i Marketit', 'customer'),
  ('6b000000-0000-0000-0000-000000000003', current_setting('test.furra')::uuid, 'Mulliri Drini', 'supplier');

create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = p_code;
$$;
create function pg_temp.owed() returns text language sql as $$
  select coalesce(string_agg(b.side || ' ' || a.code || ' ' || coalesce(p.name, '-') || ' ' || b.opening || '/' || b.balance || '/' || b.invoiced,
                             ', ' order by b.side desc, a.code, coalesce(p.name, '-')), '')
  from public.open_partner_balances(current_setting('test.furra')::uuid) b
  join public.accounts a on a.id = b.account_id left join public.partners p on p.id = b.partner_id;
$$;
create function pg_temp.entry_lines(p_request uuid) returns text language sql as $$
  select e.description || ' ' || e.entry_date || ' ' || string_agg(a.code || ':' || l.debit || '/' || l.credit || ':' || coalesce(p.name, '-'), ',' order by l.line_no)
  from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
  join public.accounts a on a.id = l.account_id left join public.partners p on p.id = l.partner_id
  where e.source = 'payment' and e.source_id = p_request group by e.id;
$$;
create function pg_temp.collect(p_partner uuid, p_amount numeric, p_on date, p_method text, p_request int, p_company text default 'test.furra')
returns uuid language sql as $$
  select public.collect_customer_balance(current_setting(p_company)::uuid, p_partner, p_amount, p_on, p_method,
    ('6d000000-0000-0000-0000-' || lpad(p_request::text, 12, '0'))::uuid);
$$;
create function pg_temp.pay(p_kind text, p_amount numeric, p_on date, p_method text, p_request int) returns uuid language sql as $$
  select public.pay_payroll_balance(current_setting('test.furra')::uuid, p_kind, p_amount, p_on, p_method,
    ('6e000000-0000-0000-0000-' || lpad(p_request::text, 12, '0'))::uuid);
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- From before Kontix: customers owe 400.00 with no name and Hotel Bjeshka 100.00; suppliers are owed 80.00.
-- Then an invoice of 23.60 to Hotel Bjeshka, an approved bill of 106.20 with no invoice row, and October's payroll.
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.opening', public.save_draft(jsonb_build_object('company_id', current_setting('test.furra'),
  'entry_date', '2026-10-01', 'description', 'Gjendja fillestare', 'source', 'opening', 'lines', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('2410'), 'debit', '400.00'),
  jsonb_build_object('account_id', pg_temp.acc('2410'), 'debit', '100.00', 'partner_id', '6b000000-0000-0000-0000-000000000001'),
  jsonb_build_object('account_id', pg_temp.acc('4010'), 'credit', '80.00'),
  jsonb_build_object('account_id', pg_temp.acc('3010'), 'credit', '420.00'))))::text, true);
select public.post_draft(current_setting('test.opening')::uuid);
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-05', 'Fatura e AI-së', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6010'), 'debit', '106.20'),
  jsonb_build_object('account_id', pg_temp.acc('4010'), 'credit', '106.20', 'partner_id', '6b000000-0000-0000-0000-000000000003')));
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-31', 'Pagat', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6100'), 'debit', '800.00'),
  jsonb_build_object('account_id', pg_temp.acc('6110'), 'debit', '40.00'),
  jsonb_build_object('account_id', pg_temp.acc('4110'), 'credit', '713.00'),
  jsonb_build_object('account_id', pg_temp.acc('4210'), 'credit', '47.00'),
  jsonb_build_object('account_id', pg_temp.acc('4310'), 'credit', '80.00')));
select set_config('request.jwt.claims', '', true);
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('6c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'sales', '6b000000-0000-0000-0000-000000000001', 'draft-1', '2026-10-10');
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
values ('6c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 1, 'Bukë', 1, 20.00,
  (select r.id from public.vat_rates r where r.code = 'standard'), pg_temp.acc('7010'), 0, 0);
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000001"}', true);
select public.post_invoice('6c000000-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------------------
-- Rights and reads
-- ---------------------------------------------------------------------------
select ok(bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute')), 'Signed-in users may call the three functions; anon and service_role may not')
from unnest(array['public.open_partner_balances(uuid)', 'public.collect_customer_balance(uuid, uuid, numeric, date, text, uuid)',
  'public.pay_payroll_balance(uuid, text, numeric, date, text, uuid)']) f;
select ok(not has_function_privilege('authenticated', 'public.check_balance_payment(uuid, numeric, date, text, uuid)', 'execute'),
  'The shared check is not for callers');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000003"}', true);
select is(pg_temp.owed(), 'receivable 2410 - 400.00/400.00/0.00, receivable 2410 Hotel Bjeshka 100.00/123.60/23.60, '
  || 'payable 4010 - 80.00/80.00/0.00, payable 4010 Mulliri Drini 0.00/106.20/0.00',
  'The owner reads each balance: opening part, balance, and what open invoices cover');
select is((select sum(b.balance) from public.open_partner_balances(current_setting('test.furra')::uuid) b where b.side = 'receivable'),
  (select sum(x.debit - x.credit) from public.account_balances x where x.account_id = pg_temp.acc('2410')),
  'The receivables add up to account 2410');
select is((select sum(b.balance) from public.open_partner_balances(current_setting('test.furra')::uuid) b where b.side = 'payable'),
  (select sum(x.credit - x.debit) from public.account_balances x where x.account_id = pg_temp.acc('4010')),
  'The payables add up to account 4010');
select throws_ok($$select pg_temp.collect(null, 10, '2026-10-20', 'bank', 1)$$, 'P0001', 'KX006', 'The owner (view only) can''t collect');
select throws_ok($$select pg_temp.pay('wages', 10, '2026-10-31', 'bank', 1)$$, 'P0001', 'KX006', 'nor pay wages');
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000002"}', true);
select is(pg_temp.owed(), '', 'B reads nothing of A''s company');
select throws_ok($$select pg_temp.collect(null, 10, '2026-10-20', 'bank', 2)$$, 'P0001', 'KX006', 'B can''t collect for A''s company');
select throws_ok($$select pg_temp.pay('wages', 10, '2026-10-31', 'bank', 2)$$, 'P0001', 'KX006', 'nor pay its wages');

-- ---------------------------------------------------------------------------
-- Collecting
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-000000000001"}', true);
select throws_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000002', 10, '2026-10-20', 'bank', 3)$$,
  'P0001', 'KX006', 'A partner of another company: KX006');
select throws_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000001', 100.01, '2026-10-20', 'bank', 4)$$,
  'P0001', 'KX007', 'Not a cent more than the part no invoice covers');
select lives_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000001', 60, '2026-10-20', 'bank', 5)$$, 'A collects 60.00 of the old debt');
select is(pg_temp.entry_lines('6d000000-0000-0000-0000-000000000005'),
  'Arkëtim i borxhit · Hotel Bjeshka 2026-10-20 2610:60.00/0.00:Hotel Bjeshka,2410:0.00/60.00:Hotel Bjeshka',
  'One entry: debit the bank, credit 2410, the customer on both lines');
select throws_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000001', 60, '2026-10-20', 'bank', 5)$$,
  'P0001', 'KX010', 'The same request again: KX010');
select throws_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000001', 40.01, '2026-10-21', 'cash', 6)$$,
  'P0001', 'KX007', 'After 60.00 only 40.00 is left');
select lives_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000001', 40, '2026-10-21', 'cash', 7)$$, 'The last 40.00 comes in cash');
select lives_ok($$select public.record_payment('6c000000-0000-0000-0000-000000000001', 23.60, '2026-10-22', 'bank', '6d000000-0000-0000-0000-000000000008')$$,
  'The invoice is still collected with record_payment');
select throws_ok($$select pg_temp.collect('6b000000-0000-0000-0000-000000000003', 1, '2026-10-21', 'cash', 9)$$,
  'P0001', 'KX007', 'A partner who owes nothing: KX007');
select lives_ok($$select pg_temp.collect(null, 400, '2026-10-23', 'bank', 10)$$, 'The 400.00 with no customer is collected');
select is(pg_temp.entry_lines('6d000000-0000-0000-0000-000000000010'),
  'Arkëtim pa klient 2026-10-23 2610:400.00/0.00:-,2410:0.00/400.00:-', 'with no partner on the lines');
select is((select sum(x.debit - x.credit)::text from public.account_balances x where x.account_id = pg_temp.acc('2410')), '0.00',
  'and account 2410 is zero');

-- ---------------------------------------------------------------------------
-- Wages, wage tax, pension
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.pay('wages', 713.01, '2026-10-31', 'bank', 3)$$, 'P0001', 'KX007', 'Not more than the 713.00 of net wages');
select lives_ok($$select pg_temp.pay('wages', 713, '2026-10-31', 'bank', 4)$$, 'A pays the net wages');
select is(pg_temp.entry_lines('6e000000-0000-0000-0000-000000000004'),
  'Pagesë e pagave neto 2026-10-31 4110:713.00/0.00:-,2610:0.00/713.00:-', 'Debit 4110, credit the bank');
select throws_ok($$select pg_temp.pay('wages', 713, '2026-10-31', 'bank', 4)$$, 'P0001', 'KX010', 'The same request again: KX010');
select throws_ok($$select pg_temp.pay('wages', 0.01, '2026-10-31', 'bank', 5)$$, 'P0001', 'KX007', 'Nothing is left to pay');
select lives_ok($$select pg_temp.pay('wage_tax', 47, '2026-11-15', 'bank', 6)$$, 'A pays the wage tax');
select lives_ok($$select pg_temp.pay('pension', 80, '2026-11-15', 'cash', 7)$$, 'and the pension');
select is(pg_temp.entry_lines('6e000000-0000-0000-0000-000000000006') || ' · ' || pg_temp.entry_lines('6e000000-0000-0000-0000-000000000007'),
  'Pagesë e tatimit në paga 2026-11-15 4210:47.00/0.00:-,2610:0.00/47.00:- · Pagesë e kontributeve pensionale 2026-11-15 4310:80.00/0.00:-,2650:0.00/80.00:-',
  'each from its own account');

-- ---------------------------------------------------------------------------
-- Refusals
-- ---------------------------------------------------------------------------
reset role;
select public.post_entry(current_setting('test.furra')::uuid, '2026-11-20', 'Borxh', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('2410'), 'debit', '50.00'),
  jsonb_build_object('account_id', pg_temp.acc('4110'), 'credit', '50.00')));
set local role authenticated;
select throws_ok($$select pg_temp.collect(null, 50, '2026-09-30', 'bank', 11)$$, 'P0001', 'KX004', 'Collected in sealed September: KX004');
select throws_ok($$select pg_temp.pay('wages', 50, '2026-09-30', 'bank', 11)$$, 'P0001', 'KX004', 'Wages paid in sealed September: KX004');
select throws_ok($$select pg_temp.pay('rent', 50, '2026-11-21', 'bank', 12)$$, 'P0001', 'KX007', 'An unknown kind: KX007');
select throws_ok($$select pg_temp.collect(null, 10.005, '2026-11-21', 'bank', 13)$$, 'P0001', 'KX007', 'Three decimals: KX007');
select throws_ok($$select pg_temp.collect(null, 'NaN'::numeric, '2026-11-21', 'card', 14)$$, 'P0001', 'KX007', 'NaN or an unknown method: KX007');
select is((select count(*)::int from public.journal_entries e where e.source = 'payment' and e.company_id = current_setting('test.furra')::uuid), 7,
  'The refused calls posted nothing: 7 payments in all');

select * from finish();
rollback;
