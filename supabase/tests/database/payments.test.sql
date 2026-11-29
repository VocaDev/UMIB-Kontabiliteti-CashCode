-- Kontix #155: record_payment pays a posted invoice in part or in full, never more than is open,
-- once per request; invoice_open_amounts shows what is left; payments are append-only; a Storno of a
-- payment opens the invoice again, and a Storno of the invoice closes it to payments.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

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
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

insert into public.partners (id, company_id, name, kind) values
  ('c0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', 'customer'),
  ('c0000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Mulliri Drini', 'supplier');

-- A sale of 118.00 (100.00 + 18% VAT), a purchase of 59.00 (50.00 + 18%), a sale of 23.60 that will be
-- cancelled with Storno, and a draft that stays a draft.
create temp table inv (key text primary key, id uuid not null default gen_random_uuid());
insert into inv (key) values ('sale'), ('buy'), ('cancel'), ('draft');
grant select on inv to authenticated;
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
select i.id, current_setting('test.furra')::uuid, d.kind, d.partner::uuid, d.number, '2026-10-10'
from inv i join (values
  ('sale',  'sales',    'c0000000-0000-0000-0000-000000000001', 'draft-sale'),
  ('buy',   'purchase', 'c0000000-0000-0000-0000-000000000002', 'F-77'),
  ('cancel', 'sales',   'c0000000-0000-0000-0000-000000000001', 'draft-cancel'),
  ('draft', 'sales',    'c0000000-0000-0000-0000-000000000001', 'draft-draft')) as d (key, kind, partner, number)
on d.key = i.key;
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select i.id, current_setting('test.furra')::uuid, 1, 'Mall', 1, l.price,
  (select r.id from public.vat_rates r where r.code = 'standard'),
  (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = l.account), 0, 0
from inv i join (values ('sale', 100.00, '7010'), ('buy', 50.00, '6010'), ('cancel', 20.00, '7010'), ('draft', 10.00, '7010')) as l (key, price, account)
on l.key = i.key;

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select public.post_invoice((select id from inv where key = 'sale'));
select public.post_invoice((select id from inv where key = 'buy'));
select public.post_invoice((select id from inv where key = 'cancel'));
select set_config('request.jwt.claims', '', true);

-- The open amount of an invoice, and the lines of a payment's entry as account:debit/credit.
create function pg_temp.open_of(p_key text) returns text language sql as $$
  select o.amount_paid || '/' || o.amount_open from public.invoice_open_amounts o where o.invoice_id = (select id from inv where key = p_key);
$$;
create function pg_temp.payment_lines(p_request uuid) returns text language sql as $$
  select string_agg(a.code || ':' || l.debit || '/' || l.credit, ',' order by l.line_no)
  from public.journal_entries e join public.journal_lines l on l.entry_id = e.id join public.accounts a on a.id = l.account_id
  where e.source = 'payment' and e.source_id = p_request;
$$;
grant execute on function pg_temp.open_of(text), pg_temp.payment_lines(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.record_payment(uuid, numeric, date, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.record_payment(uuid, numeric, date, text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.record_payment(uuid, numeric, date, text, uuid)', 'execute'),
  'Signed-in users may call record_payment; anon and service_role may not');
select ok(has_table_privilege('authenticated', 'public.invoice_payments', 'select')
  and not has_table_privilege('authenticated', 'public.invoice_payments', 'insert')
  and not has_table_privilege('authenticated', 'public.invoice_payments', 'update'),
  'Users read payments but never write them');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.record_payment((select id from inv where key = 'sale'), 10, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-0000000000b1')$$,
  'P0001', 'KX006', 'B can''t pay an invoice of A''s company: KX006');
select is((select count(*)::int from public.invoice_open_amounts where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s open amounts');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$select public.record_payment((select id from inv where key = 'sale'), 10, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-0000000000c1')$$,
  'P0001', 'KX006', 'The owner (view only) can''t record a payment: KX006');
select is(pg_temp.open_of('sale'), '0.00/118.00', 'The owner reads the open amount: nothing paid, 118.00 open');

-- ---------------------------------------------------------------------------
-- A collects the sale in two parts
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok($$select public.record_payment((select id from inv where key = 'sale'), 50.00, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000001')$$,
  'A records a part payment of 50.00 by bank');
select is(pg_temp.open_of('sale'), '50.00/68.00', 'Paid 50.00, open 68.00');
select is(pg_temp.payment_lines('e0000000-0000-0000-0000-000000000001'), '2610:50.00/0.00,2410:0.00/50.00',
  'Bank up, receivable down');
select is((select count(*)::int from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
           where e.source_id = 'e0000000-0000-0000-0000-000000000001' and l.partner_id = 'c0000000-0000-0000-0000-000000000001'), 2,
  'Both lines carry the customer');
select is((select e.description from public.journal_entries e where e.source_id = 'e0000000-0000-0000-0000-000000000001'),
  'Arkëtim i SH-2026-0001 · Hotel Bjeshka', 'The entry names the invoice and the customer');
select throws_ok($$select public.record_payment((select id from inv where key = 'sale'), 50.00, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'KX010', 'The same request twice: KX010');
select throws_ok($$select public.record_payment((select id from inv where key = 'sale'), 68.01, '2026-10-21', 'cash', 'e0000000-0000-0000-0000-000000000002')$$,
  'P0001', 'KX007', 'More than is open (68.01 of 68.00): KX007');
select lives_ok($$select public.record_payment((select id from inv where key = 'sale'), 68.00, '2026-10-21', 'cash', 'e0000000-0000-0000-0000-000000000003')$$,
  'A records the rest, 68.00 in cash');
select is(pg_temp.open_of('sale'), '118.00/0.00', 'Two part payments bring the open amount to 0.00');
select is(pg_temp.payment_lines('e0000000-0000-0000-0000-000000000003'), '2650:68.00/0.00,2410:0.00/68.00',
  'Cash up, receivable down');
select throws_ok($$select public.record_payment((select id from inv where key = 'sale'), 0.01, '2026-10-22', 'bank', 'e0000000-0000-0000-0000-000000000004')$$,
  'P0001', 'KX007', 'A fully paid invoice can''t be paid again: KX007');

-- ---------------------------------------------------------------------------
-- A pays the supplier, and the refusals
-- ---------------------------------------------------------------------------
select lives_ok($$select public.record_payment((select id from inv where key = 'buy'), 59.00, '2026-10-25', 'bank', 'e0000000-0000-0000-0000-000000000005')$$,
  'A pays the supplier''s 59.00 by bank');
select is(pg_temp.payment_lines('e0000000-0000-0000-0000-000000000005') || ' ' || pg_temp.open_of('buy'),
  '4010:59.00/0.00,2610:0.00/59.00 59.00/0.00', 'Payable down, bank down, nothing left open');
select throws_ok($$select public.record_payment((select id from inv where key = 'draft'), 1, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000006')$$,
  'P0001', 'KX007', 'A draft invoice has nothing open: KX007');
select throws_ok($$select public.record_payment((select id from inv where key = 'buy'), 1, '2026-10-20', 'card', 'e0000000-0000-0000-0000-000000000007')$$,
  'P0001', 'KX007', 'An unknown method: KX007, like the other bad inputs');
select throws_ok($$select public.record_payment((select id from inv where key = 'buy'), 0, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000008')$$,
  'P0001', 'KX007', 'Zero: KX007');
select throws_ok($$select public.record_payment((select id from inv where key = 'buy'), -5, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000009')$$,
  'P0001', 'KX007', 'A negative amount: KX007');
select throws_ok($$select public.record_payment((select id from inv where key = 'buy'), 'NaN', '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000010')$$,
  'P0001', 'KX007', 'NaN: KX007');
select throws_ok($$select public.record_payment((select id from inv where key = 'buy'), 1.005, '2026-10-20', 'bank', 'e0000000-0000-0000-0000-000000000011')$$,
  'P0001', 'KX007', 'Three decimals: KX007');
select throws_ok($$select public.record_payment((select id from inv where key = 'buy'), 1, '2026-10-20', 'bank', null)$$,
  'P0001', 'KX007', 'No request id: KX007');
select throws_ok($$select public.record_payment((select id from inv where key = 'cancel'), 1, '2026-10-09', 'bank', 'e0000000-0000-0000-0000-000000000013')$$,
  'P0001', 'KX007', 'A payment dated before the invoice (10 Oct), with 23.60 open: KX007');

-- ---------------------------------------------------------------------------
-- Storno: a reversed payment opens the invoice again; a reversed invoice takes no payment
-- ---------------------------------------------------------------------------
select public.reverse_entry((select e.id from public.journal_entries e where e.source_id = 'e0000000-0000-0000-0000-000000000005'),
  '2026-10-26', 'Pagesa u kthye');
select is(pg_temp.open_of('buy'), '0.00/59.00', 'After the Storno of its payment, the supplier''s 59.00 is open again');
select lives_ok($$select public.record_payment((select id from inv where key = 'buy'), 59.00, '2026-10-27', 'bank', 'e0000000-0000-0000-0000-000000000014')$$,
  'The reopened bill can be paid again');
select is(pg_temp.open_of('buy'), '59.00/0.00', 'Only the payment that stands counts: 59.00 paid, nothing open');
select public.reverse_entry((select entry_id from public.invoices where id = (select id from inv where key = 'cancel')),
  '2026-10-28', 'Fatura u anulua');
select throws_ok($$select public.record_payment((select id from inv where key = 'cancel'), 1, '2026-10-29', 'bank', 'e0000000-0000-0000-0000-000000000015')$$,
  'P0001', 'KX007', 'A reversed invoice takes no payment, though nothing was paid on it: KX007');
select is(pg_temp.open_of('cancel'), null, 'A reversed invoice is no longer listed as open');

reset role;
insert into inv (key) values ('late');
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
select id, current_setting('test.furra')::uuid, 'sales', 'c0000000-0000-0000-0000-000000000001', 'draft-late', '2026-10-12' from inv where key = 'late';
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, account_id, net)
select id, current_setting('test.furra')::uuid, 1, 'Mall', 1, 10,
  (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '7010'), 0
from inv where key = 'late';
set local role authenticated;
select public.post_invoice((select id from inv where key = 'late'));
reset role;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 10;
set local role authenticated;
select throws_ok($$select public.record_payment((select id from inv where key = 'late'), 5, '2026-10-30', 'bank', 'e0000000-0000-0000-0000-000000000012')$$,
  'P0001', 'KX004', 'A payment dated in a sealed month: KX004');
select is(pg_temp.open_of('late'), '0.00/10.00', 'The refused payment wrote nothing');

reset role;
select throws_ok($$update public.invoice_payments set amount = 1$$, 'P0001', 'KX011', 'Payments are append-only');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

-- Company separation of the rows (#190): B gets none of A's payments
set local role authenticated;
select ok((select count(*) from public.invoice_payments where company_id = current_setting('test.furra')::uuid) > 0, 'A reads its payments');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is((select count(*)::int from public.invoice_payments where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s payments');

select * from finish();
rollback;
