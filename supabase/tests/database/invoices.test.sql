-- Kontix #155: post_invoice recomputes a draft invoice, numbers a sale without gaps, posts it through
-- ledger_post_entry, and freezes it; only an admin or accountant of the invoice's company may.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (view only), B admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
-- A's second company, which isn't VAT-registered.
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.kafe', public.create_company('Kafe pa TVSH', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

insert into public.partners (id, company_id, name, kind) values
  ('c0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', 'customer'),
  ('c0000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Mulliri Drini', 'supplier');

-- Draft invoices with placeholder numbers and wrong saved amounts, as a form could leave them.
create temp table inv (key text primary key, id uuid not null default gen_random_uuid());
insert into inv (key) values ('sale1'), ('sale2'), ('sealed'), ('next'), ('y2027'), ('buy'), ('empty'), ('noacct'), ('novat');
grant select on inv to authenticated;

insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
select i.id, current_setting('test.furra')::uuid, d.kind, d.partner::uuid, 'draft-' || i.key, d.issued::date
from inv i join (values
  ('sale1',  'sales',    'c0000000-0000-0000-0000-000000000001', '2026-10-20'),
  ('sale2',  'sales',    'c0000000-0000-0000-0000-000000000001', '2026-10-21'),
  ('sealed', 'sales',    'c0000000-0000-0000-0000-000000000001', '2026-09-15'),
  ('next',   'sales',    'c0000000-0000-0000-0000-000000000001', '2026-10-22'),
  ('y2027',  'sales',    'c0000000-0000-0000-0000-000000000001', '2027-01-10'),
  ('buy',    'purchase', 'c0000000-0000-0000-0000-000000000002', '2026-10-05'),
  ('empty',  'sales',    'c0000000-0000-0000-0000-000000000001', '2026-10-23'),
  ('noacct', 'sales',    'c0000000-0000-0000-0000-000000000001', '2026-10-23'),
  ('novat',  'sales',    'c0000000-0000-0000-0000-000000000001', '2026-10-24')) as d (key, kind, partner, issued)
on d.key = i.key;
update public.invoices set number = 'F-77' where id = (select id from inv where key = 'buy');

-- The company that isn't VAT-registered: a sale with a VAT rate on its line, and one without.
insert into public.partners (id, company_id, name, kind) values
  ('c0000000-0000-0000-0000-000000000003', current_setting('test.kafe')::uuid, 'Klient i Kafes', 'customer');
insert into inv (key) values ('kafevat'), ('kafeplain');
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
select i.id, current_setting('test.kafe')::uuid, 'sales', 'c0000000-0000-0000-0000-000000000003', 'draft-' || i.key, '2026-10-20'
from inv i where i.key in ('kafevat', 'kafeplain');
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select i.id, current_setting('test.kafe')::uuid, 1, 'Kafe', 1.000, 10.0000,
  case when i.key = 'kafevat' then (select r.id from public.vat_rates r where r.code = 'standard') end,
  (select a.id from public.accounts a where a.company_id = current_setting('test.kafe')::uuid and a.code = '7010'), 1, 1
from inv i where i.key in ('kafevat', 'kafeplain');

insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select i.id, current_setting('test.furra')::uuid, l.line_no, l.description, l.qty, l.price,
  (select r.id from public.vat_rates r where r.code = l.rate),
  (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = l.account),
  1, 1
from inv i join (values
  ('sale1',  1, 'Bukë',      2.000, 50.0000, 'standard', '7010'),
  ('sale1',  2, 'Libër',     1.000,  9.9900, 'reduced',  '7010'),
  ('sale2',  1, 'Bukë',      1.000, 10.0000, 'standard', '7010'),
  ('sealed', 1, 'Bukë',      1.000, 10.0000, 'standard', '7010'),
  ('next',   1, 'Bukë',      1.000, 10.0000, 'standard', '7010'),
  ('y2027',  1, 'Bukë',      1.000, 10.0000, 'standard', '7010'),
  ('buy',    1, 'Miell',     4.000, 12.5000, 'standard', '6010'),
  ('noacct', 1, 'Pa llogari', 1.000, 5.0000, 'standard', null),
  ('novat',  1, 'Pa TVSH',   2.000, 10.0000, null,       '7010')) as l (key, line_no, description, qty, price, rate, account)
on l.key = i.key;

-- The lines of an entry as text: account:debit/credit:vat code:vat role, in line order.
create function pg_temp.entry_lines(p_invoice uuid) returns text language sql as $$
  select string_agg(a.code || ':' || l.debit || '/' || l.credit || ':' || coalesce(c.code, '-') || ':' || coalesce(l.vat_role, '-'),
                    ',' order by l.line_no)
  from public.invoices i
  join public.journal_lines l on l.entry_id = i.entry_id
  join public.accounts a on a.id = l.account_id
  left join public.vat_codes c on c.id = l.vat_code_id
  where i.id = p_invoice;
$$;
grant execute on function pg_temp.entry_lines(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Who may call it
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.post_invoice(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.post_invoice(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.post_invoice(uuid)', 'execute'),
  'Signed-in users may call post_invoice; anon and service_role may not');
select ok(not has_function_privilege('authenticated', 'public.invoice_vat_code(text, text)', 'execute')
  and not has_table_privilege('authenticated', 'public.invoice_counters', 'select'),
  'The VAT-code helper and the counters are internal');

set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.post_invoice((select id from inv where key = 'sale1'))$$,
  'P0001', 'KX006', 'B can''t post an invoice of A''s company: KX006');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$select public.post_invoice((select id from inv where key = 'sale1'))$$,
  'P0001', 'KX006', 'The owner (view only) can''t post: KX006');
select throws_ok($$select public.post_invoice('00000000-0000-0000-0000-000000000000')$$,
  'P0001', 'KX006', 'An unknown invoice looks like someone else''s: KX006');

-- ---------------------------------------------------------------------------
-- A posts a sale: recomputed, numbered, posted, frozen
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok($$select public.post_invoice((select id from inv where key = 'sale1'))$$, 'A posts a sales invoice');

select is((select number from public.invoices where id = (select id from inv where key = 'sale1')), 'SH-2026-0001',
  'The first sale of 2026 is SH-2026-0001, in place of its placeholder');
select is((select string_agg(net || '/' || vat, ',' order by line_no) from public.invoice_lines
           where invoice_id = (select id from inv where key = 'sale1')),
  '100.00/18.00,9.99/0.80', 'Each line is recomputed: 2 x 50.00 at 18%, and 9.99 at 8% (0.7992 rounds to 0.80)');
select is((select net_total || '|' || vat_total || '|' || gross_total || '|' || status from public.invoices
           where id = (select id from inv where key = 'sale1')),
  '109.99|18.80|128.79|posted', 'The totals are the sums of the recomputed lines, and the invoice is posted');
select is(pg_temp.entry_lines((select id from inv where key = 'sale1')),
  '2410:128.79/0.00:-:-,7010:0.00/100.00:out_18:base,7010:0.00/9.99:out_8:base,4720:0.00/18.00:out_18:tax,4720:0.00/0.80:out_8:tax',
  'Receivable for the gross, revenue per VAT code as the base, VAT payable per code as the tax');
select is((select count(*)::int from public.invoices i join public.journal_lines l on l.entry_id = i.entry_id
           where i.id = (select id from inv where key = 'sale1') and l.partner_id is distinct from i.partner_id),
  0, 'Every line of the entry carries the customer');
select is((select e.source || ' ' || (e.source_id = i.id) || ' ' || e.description
           from public.invoices i join public.journal_entries e on e.id = i.entry_id
           where i.id = (select id from inv where key = 'sale1')),
  'invoice true Faturë shitjeje SH-2026-0001 · Hotel Bjeshka', 'The entry says where it comes from');
select is((select sum(l.debit) = sum(l.credit) from public.invoices i join public.journal_lines l on l.entry_id = i.entry_id
           where i.id = (select id from inv where key = 'sale1')), true, 'Debit equals credit');

select throws_ok($$select public.post_invoice((select id from inv where key = 'sale1'))$$,
  'P0001', 'KX010', 'A second post of the same invoice: KX010');
select throws_ok($$update public.invoices set due_date = '2026-12-31' where id = (select id from inv where key = 'sale1')$$,
  'P0001', 'KX010', 'A posted invoice is frozen');
select throws_ok($$update public.invoice_lines set description = 'Tjetër' where invoice_id = (select id from inv where key = 'sale1')$$,
  'P0001', 'KX010', 'Its lines are frozen too');

-- ---------------------------------------------------------------------------
-- Numbers: next one, no gap after a failed post, a new year starts again
-- ---------------------------------------------------------------------------
select lives_ok($$select public.post_invoice((select id from inv where key = 'sale2'))$$, 'A posts a second sale');
select is((select number from public.invoices where id = (select id from inv where key = 'sale2')), 'SH-2026-0002',
  'The second sale is SH-2026-0002');
select throws_ok($$select public.post_invoice((select id from inv where key = 'sealed'))$$,
  'P0001', 'KX004', 'A sale in a sealed month: KX004');
select is((select number || ' ' || status from public.invoices where id = (select id from inv where key = 'sealed')),
  'draft-sealed draft', 'The refused invoice keeps its placeholder and stays a draft');
select lives_ok($$select public.post_invoice((select id from inv where key = 'next'))$$, 'A posts the next sale');
select is((select number from public.invoices where id = (select id from inv where key = 'next')), 'SH-2026-0003',
  'The refused post used no number: SH-2026-0003 follows 0002');
select lives_ok($$select public.post_invoice((select id from inv where key = 'y2027'))$$, 'A posts a sale of 2027');
select is((select number from public.invoices where id = (select id from inv where key = 'y2027')), 'SH-2027-0001',
  'The first sale of 2027 is SH-2027-0001');

-- ---------------------------------------------------------------------------
-- A purchase, a company line without VAT, and the refusals
-- ---------------------------------------------------------------------------
select lives_ok($$select public.post_invoice((select id from inv where key = 'buy'))$$, 'A posts a purchase invoice');
select is((select number || ' ' || pg_temp.entry_lines(id) from public.invoices where id = (select id from inv where key = 'buy')),
  'F-77 4010:0.00/59.00:-:-,6010:50.00/0.00:in_18:base,4710:9.00/0.00:in_18:tax',
  'A purchase keeps the supplier''s number: payable for the gross, expense and deductible VAT');
select lives_ok($$select public.post_invoice((select id from inv where key = 'novat'))$$, 'A posts a sale with no VAT rate');
select is(pg_temp.entry_lines((select id from inv where key = 'novat')), '2410:20.00/0.00:-:-,7010:0.00/20.00:-:-',
  'A line without a VAT rate has no VAT and no VAT code');
select throws_ok($$select public.post_invoice((select id from inv where key = 'empty'))$$,
  'P0001', 'KX002', 'An invoice without lines: KX002');
select throws_ok($$select public.post_invoice((select id from inv where key = 'noacct'))$$,
  'P0001', 'KX003', 'A line without an account: KX003');


-- A company that isn't VAT-registered books no VAT, even when a line asks for it.
select throws_ok($$select public.post_invoice((select id from inv where key = 'kafevat'))$$,
  'P0001', 'KX007', 'A company that isn''t VAT-registered can''t post a line with a VAT rate: KX007');
select is((select status || ' ' || vat_total || ' ' || (entry_id is null) from public.invoices where id = (select id from inv where key = 'kafevat')),
  'draft 0.00 true', 'The refused invoice stays a draft, with no VAT and no entry');
select lives_ok($$select public.post_invoice((select id from inv where key = 'kafeplain'))$$,
  'The same company posts a sale without a VAT rate');

select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

-- ---------------------------------------------------------------------------
-- Company separation of the rows (#190): B gets nothing of A's invoices or of the entries they posted
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select ok((select count(*) from public.invoices where company_id = current_setting('test.furra')::uuid and status = 'posted') > 0
  and (select count(*) from public.invoice_lines where company_id = current_setting('test.furra')::uuid) > 0
  and (select count(*) from public.journal_lines where company_id = current_setting('test.furra')::uuid) > 0,
  'A reads its posted invoices, their lines and their entry lines');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is((select count(*)::int from public.invoices where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.invoice_lines where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.journal_entries where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.journal_lines where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s invoices, invoice lines, entries or entry lines');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

-- ---------------------------------------------------------------------------
-- The SH- series belongs to post_invoice (checked as the owner, so the rule holds for every writer)
-- ---------------------------------------------------------------------------
reset role;
select throws_ok($$insert into public.invoices (company_id, kind, partner_id, number, issue_date)
  values (current_setting('test.furra')::uuid, 'sales', 'c0000000-0000-0000-0000-000000000001', 'SH-2026-0005', '2026-10-25')$$,
  '23514', null, 'A draft sale can''t take a number of the SH- series');
select throws_ok($$update public.invoices set number = 'SH-2026-0099' where id = (select id from inv where key = 'empty')$$,
  '23514', null, 'A draft sale can''t be renamed into the SH- series either');
select lives_ok($$insert into public.invoices (company_id, kind, partner_id, number, issue_date)
  values (current_setting('test.furra')::uuid, 'purchase', 'c0000000-0000-0000-0000-000000000002', 'SH-2026-0005', '2026-10-25')$$,
  'A supplier''s bill may carry any number, SH- too');

select * from finish();
rollback;
