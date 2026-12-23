-- Kontix #392: the 9% tax held back from rent. post_rent_tax withholds it from a rent that is still owed, or adds it
-- to one paid whole; an exempt landlord is recorded; nothing is withheld twice; a Storno can't leave the tax alone.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

insert into auth.users (id, email) values
  ('7a000000-0000-0000-0000-000000000001', 'a@rent.kontix'),
  ('7a000000-0000-0000-0000-000000000002', 'b@rent.kontix'),
  ('7a000000-0000-0000-0000-000000000003', 'o@rent.kontix');
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.a', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000002"}', true);
select set_config('test.b', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.a')::uuid, '7a000000-0000-0000-0000-000000000003', 'owner');
insert into public.partners (id, company_id, name, kind) values
  ('7b000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'Prona Sh.p.k.', 'supplier');

create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.a')::uuid and a.code = p_code;
$$;
create function pg_temp.vat(p_code text) returns uuid language sql as $$ select id from public.vat_codes where code = p_code; $$;
create function pg_temp.balance(p_code text) returns numeric language sql as $$
  select coalesce(sum(l.credit - l.debit), 0) from public.journal_lines l where l.account_id = pg_temp.acc(p_code);
$$;
-- state base/tax mode, of one entry
create function pg_temp.rent(p_entry text) returns text language sql as $$
  select r.state || ' ' || r.base || '/' || r.tax || ' ' || r.mode
  from public.rent_tax_rows(current_setting('test.a')::uuid, '2026-01-01', '2026-12-31') r
  where r.entry_id = current_setting('test.' || p_entry)::uuid;
$$;
create function pg_temp.lines(p_decision text) returns text language sql as $$
  select string_agg(a.code || ':' || l.debit || '/' || l.credit, ',' order by l.line_no)
  from public.rent_tax_decisions d join public.journal_lines l on l.entry_id = d.tax_entry_id
  join public.accounts a on a.id = l.account_id where d.id = current_setting('test.' || p_decision)::uuid;
$$;
create function pg_temp.post(p_name text, p_date date, p_lines jsonb) returns text language sql as $$
  select set_config('test.' || p_name, public.post_entry(current_setting('test.a')::uuid, p_date, 'Qiraja ' || p_name, p_lines)::text, true);
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------------------
-- The rate, the account and the rights
-- ---------------------------------------------------------------------------
select is((select rate from public.tax_rates where kind = 'rent_withheld'), 9.000, 'The rate is configuration: 9%');
select is((select type from public.accounts where id = pg_temp.acc('4220')), 'liability', 'A new company has the account 4220');
select ok(not has_table_privilege('authenticated', 'public.rent_tax_decisions', 'insert')
  and not has_table_privilege('authenticated', 'public.rent_tax_decisions', 'update')
  and not has_table_privilege('authenticated', 'public.tax_rates', 'update')
  and not has_table_privilege('anon', 'public.rent_tax_decisions', 'select'), 'Nobody writes the answers or the rates directly');
select ok(not has_function_privilege('anon', 'public.post_rent_tax(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.rent_tax_rows(uuid, date, date)', 'execute'), 'Not for visitors');

-- A rent bill of 300.00 + VAT 54.00, posted below
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('7c000000-0000-0000-0000-000000000001', current_setting('test.a')::uuid, 'purchase', '7b000000-0000-0000-0000-000000000001', 'Q-11', '2026-10-05');
insert into public.invoice_lines (company_id, invoice_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select current_setting('test.a')::uuid, '7c000000-0000-0000-0000-000000000001', 1, 'Qiraja tetor', 1, 300, r.id, pg_temp.acc('6020'), 0, 0
from public.vat_rates r where r.code = 'standard' order by r.valid_from desc limit 1;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000001"}', true);

-- ---------------------------------------------------------------------------
-- A bill with an invoice: 300.00 + VAT 54.00, not paid yet
-- ---------------------------------------------------------------------------
select set_config('test.bill', public.post_invoice('7c000000-0000-0000-0000-000000000001')::text, true);
select is(pg_temp.rent('bill'), 'open 300.00/27.00 owed', 'The rent waits for an answer: 9% of the rent without VAT');
select set_config('test.d1', public.post_rent_tax(current_setting('test.bill')::uuid, 'withheld')::text, true);
select is(pg_temp.lines('d1'), '4010:27.00/0.00,4220:0.00/27.00', 'The landlord is owed 27.00 less, and ATK gets it');
select is((select amount_open from public.invoice_open_amounts where invoice_id = '7c000000-0000-0000-0000-000000000001'), 327.00,
  'The bill has 354.00 - 27.00 left to pay');
select is(pg_temp.rent('bill'), 'withheld 300.00/27.00 owed', 'The rent is answered');
select is((select entry_date from public.journal_entries where id = (select tax_entry_id from public.rent_tax_decisions where id = current_setting('test.d1')::uuid)),
  '2026-10-05'::date, 'The tax has the date of the rent, so it falls in the same WR');
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.bill'), 'withheld'), 'P0001', 'KX010', 'Never twice');
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.bill'), 'exempt'), 'P0001', 'KX010',
  'A withheld rent isn''t made exempt: its tax is reversed first');
select is((select count(*)::int from public.rent_tax_rows(current_setting('test.a')::uuid, '2026-10-01', '2026-10-31')), 1,
  'The tax entry is not a rent of its own');

-- ---------------------------------------------------------------------------
-- A Storno
-- ---------------------------------------------------------------------------
select throws_ok(format('select public.reverse_entry(%L, %L, %L)', current_setting('test.bill'), '2026-10-06', 'gabim'), 'P0001', 'KX033',
  'The rent isn''t reversed while its tax stands');
select lives_ok(format('select public.reverse_entry(%L, %L, %L)',
  (select tax_entry_id from public.rent_tax_decisions where id = current_setting('test.d1')::uuid), '2026-10-06', 'gabim'), 'The tax is reversed');
select is(pg_temp.rent('bill'), 'open 300.00/27.00 owed', 'The rent waits for an answer again');
select is((select amount_open from public.invoice_open_amounts where invoice_id = '7c000000-0000-0000-0000-000000000001'), 354.00, 'and the whole bill is open');
select lives_ok(format('select public.reverse_entry(%L, %L, %L)', current_setting('test.bill'), '2026-10-06', 'gabim'), 'Now the rent can be reversed');
select is(pg_temp.rent('bill'), null, 'A reversed rent is not on the list');
select is(pg_temp.balance('4220'), 0.00, 'and no tax is owed for it');

-- ---------------------------------------------------------------------------
-- A bill approved with "Po", with no invoice: 200.00 on 4010
-- ---------------------------------------------------------------------------
select pg_temp.post('po', '2026-11-03', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6020'), 'debit', '200.00', 'partner_id', '7b000000-0000-0000-0000-000000000001'),
  jsonb_build_object('account_id', pg_temp.acc('4010'), 'credit', '200.00', 'partner_id', '7b000000-0000-0000-0000-000000000001')));
select is(pg_temp.rent('po'), 'open 200.00/18.00 owed', 'A bill without an invoice is still owed too');
select set_config('test.d2', public.post_rent_tax(current_setting('test.po')::uuid, 'withheld')::text, true);
select is(pg_temp.lines('d2'), '4010:18.00/0.00,4220:0.00/18.00', 'The same two lines');
select is((select balance from public.open_partner_balances(current_setting('test.a')::uuid)
           where partner_id = '7b000000-0000-0000-0000-000000000001' and side = 'payable'), 182.00, 'The landlord is owed 182.00');

-- ---------------------------------------------------------------------------
-- A rent paid whole from the bank: 273.00 went to the landlord, so the rent was 300.00
-- ---------------------------------------------------------------------------
select pg_temp.post('paid', '2026-11-04', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6020'), 'debit', '273.00'),
  jsonb_build_object('account_id', pg_temp.acc('2610'), 'credit', '273.00')));
select is(pg_temp.rent('paid'), 'open 300.00/27.00 paid', 'What the landlord got is the rent after tax');
select set_config('test.d3', public.post_rent_tax(current_setting('test.paid')::uuid, 'withheld')::text, true);
select is(pg_temp.lines('d3'), '6020:27.00/0.00,4220:0.00/27.00', 'The tax is a cost on top; the bank stays as the statement has it');

-- ---------------------------------------------------------------------------
-- The tax in the entry itself, as the expense form writes it
-- ---------------------------------------------------------------------------
select pg_temp.post('inside', '2026-11-05', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6020'), 'debit', '100.00'),
  jsonb_build_object('account_id', pg_temp.acc('4220'), 'credit', '9.00'),
  jsonb_build_object('account_id', pg_temp.acc('2650'), 'credit', '91.00')));
select is(pg_temp.rent('inside'), 'withheld 100.00/9.00 paid', 'An entry with its own 4220 line needs no answer');
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.inside'), 'withheld'), 'P0001', 'KX010', 'and gets no second tax');

-- ---------------------------------------------------------------------------
-- An exempt landlord, and a change of mind
-- ---------------------------------------------------------------------------
select pg_temp.post('exempt', '2026-11-06', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6020'), 'debit', '91.00'),
  jsonb_build_object('account_id', pg_temp.acc('2650'), 'credit', '91.00')));
select lives_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.exempt'), 'exempt'), 'The landlord is exempt');
select is(pg_temp.rent('exempt'), 'exempt 100.00/9.00 paid', 'It is recorded, and nothing is posted');
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.exempt'), 'exempt'), 'P0001', 'KX010', 'Once is enough');
select lives_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.exempt'), 'withheld'), 'It can still be withheld later');

-- ---------------------------------------------------------------------------
-- What is refused
-- ---------------------------------------------------------------------------
select pg_temp.post('other', '2026-11-07', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.acc('6200'), 'debit', '50.00'),
  jsonb_build_object('account_id', pg_temp.acc('2650'), 'credit', '50.00')));
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.other'), 'withheld'), 'P0001', 'KX007', 'Electricity is no rent');
select throws_ok(format('select public.post_rent_tax(%L, null)', current_setting('test.po')), 'P0001', 'KX007', 'An answer is needed');
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000002"}', true);
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.po'), 'exempt'), 'P0001', 'KX006', 'Not another company');
select is((select count(*)::int from public.rent_tax_rows(current_setting('test.a')::uuid, '2026-01-01', '2026-12-31')), 0, 'B sees none of A''s rent');
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000003"}', true);
select throws_ok(format('select public.post_rent_tax(%L, %L)', current_setting('test.po'), 'exempt'), 'P0001', 'KX006', 'The CEO only reads');
select is((select sum(tax) from public.rent_tax_rows(current_setting('test.a')::uuid, '2026-11-01', '2026-11-30') where state = 'withheld'), 63.00,
  'and he sees November''s WR: 18 + 27 + 9 + 9');

-- ---------------------------------------------------------------------------
-- Paid to ATK
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-000000000001"}', true);
select throws_ok($$select public.pay_payroll_balance(current_setting('test.a')::uuid, 'rent_tax', 63.01, '2026-12-10', 'bank', gen_random_uuid())$$,
  'P0001', 'KX007', 'Never more than is owed');
select public.pay_payroll_balance(current_setting('test.a')::uuid, 'rent_tax', 63.00, '2026-12-10', 'bank', gen_random_uuid());
select is(pg_temp.balance('4220'), 0.00, 'The tax is paid');

select * from finish();
rollback;
