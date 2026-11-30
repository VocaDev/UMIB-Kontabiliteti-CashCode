-- Kontix #190, step 1 of the manual list, automated: one month of a VAT-registered business, checked against
-- a hand calculation. The sale 1,000.00 + 18% and the bill 54.00 at 8% go through post_invoice; the cash
-- sale 236.00 and the expense 118.00 are written by hand (post_entry), as the "Shkruaj" form does.
--   Sales VAT    = 180.00 + 36.00 = 216.00   (K1 and box 30)
--   Purchase VAT =  18.00 +  4.00 =  22.00   (K1 18.00, K2 4.00, box 67)
--   VAT due      = 216.00 - 22.00 = 194.00
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

-- Fixture, as the migration owner. A is admin of Furra (VAT-registered), O its owner, B admin of Market.
insert into auth.users (id, email) values
  ('4a000000-0000-0000-0000-00000000000a', 'a@hand.test'),
  ('4a000000-0000-0000-0000-00000000000b', 'b@hand.test'),
  ('4a000000-0000-0000-0000-00000000000d', 'o@hand.test');
select set_config('request.jwt.claims', '{"sub":"4a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"4a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', '810000000', null, true, '330000000', 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '4a000000-0000-0000-0000-00000000000d', 'owner');

insert into public.partners (id, company_id, name, nui, kind) values
  ('4c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', '811000001', 'customer'),
  ('4c000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Rryma KESCO', '811000002', 'supplier'),
  ('4c000000-0000-0000-0000-000000000003', current_setting('test.furra')::uuid, 'Libraria Dukagjini', '811000003', 'supplier');

-- The two invoices as drafts, with placeholder numbers and amounts, as the forms leave them.
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('4d000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'sales', '4c000000-0000-0000-0000-000000000001', 'draft-sale', '2026-10-05'),
  ('4d000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'purchase', '4c000000-0000-0000-0000-000000000002', 'KESCO-10/26', '2026-10-12');
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, account_id, net, vat)
select l.invoice::uuid, current_setting('test.furra')::uuid, 1, l.description, 1.000, l.price,
  (select r.id from public.vat_rates r where r.code = l.rate),
  (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = l.account), 1, 1
from (values
  ('4d000000-0000-0000-0000-000000000001', 'Furnizim buke, tetor', 1000.0000, 'standard', '7010'),
  ('4d000000-0000-0000-0000-000000000002', 'Rryma, tetor', 50.0000, 'reduced', '6200')) as l (invoice, description, price, rate, account);

-- One line of Furra by account code, for post_entry.
create function pg_temp.l(p_code text, p_debit text, p_credit text, p_vat text default null, p_role text default null,
                          p_partner uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'partner_id', p_partner,
    'vat_code_id', (select id from public.vat_codes where code = p_vat), 'vat_role', p_role));
$$;
create function pg_temp.october() returns uuid language sql as $$
  select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 10;
$$;
grant execute on function pg_temp.l(text, text, text, text, text, uuid), pg_temp.october() to authenticated;

-- ---------------------------------------------------------------------------
-- October, as A
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"4a000000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.post_invoice('4d000000-0000-0000-0000-000000000001')$$, 'The sale of 1,000.00 + 18% is posted');
select is((select number || ' ' || net_total || ' ' || vat_total || ' ' || gross_total from public.invoices
           where id = '4d000000-0000-0000-0000-000000000001'),
  'SH-2026-0001 1000.00 180.00 1180.00', 'It is SH-2026-0001: 1,000.00 + 180.00 VAT = 1,180.00');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-08', 'Shitje me para në dorë', jsonb_build_array(
  pg_temp.l('2650', '236.00', null),
  pg_temp.l('7010', null, '200.00', 'out_18', 'base'),
  pg_temp.l('4720', null, '36.00', 'out_18', 'tax')))$$, 'The cash sale of 236.00 is written by hand');
select lives_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-10', 'Materiale zyre', jsonb_build_array(
  pg_temp.l('6600', '100.00', null, 'in_18', 'base', '4c000000-0000-0000-0000-000000000003'),
  pg_temp.l('4710', '18.00', null, 'in_18', 'tax', '4c000000-0000-0000-0000-000000000003'),
  pg_temp.l('2650', null, '118.00', null, null, '4c000000-0000-0000-0000-000000000003')))$$, 'The expense of 118.00 is written by hand');
select lives_ok($$select public.post_invoice('4d000000-0000-0000-0000-000000000002')$$, 'The electricity bill is posted');
select is((select vat_total || ' ' || gross_total from public.invoices where id = '4d000000-0000-0000-0000-000000000002'),
  '4.00 54.00', 'The bill is 50.00 + 4.00 VAT at 8% = 54.00');

-- ---------------------------------------------------------------------------
-- The books against the hand calculation
-- ---------------------------------------------------------------------------
select set_config('test.preview', public.vat_return_preview(pg_temp.october())::text, true);
select is((select (p ->> 'sales_vat') || ' / ' || (p ->> 'purchase_vat') || ' / ' || (p ->> 'vat_due')
           from (select current_setting('test.preview')::jsonb as p) x),
  '216.00 / 22.00 / 194.00', 'Sales VAT 216.00, purchase VAT 22.00, VAT due 194.00, as by hand');
select is((select (p -> 'sales' ->> 'c12') || ' ' || (p -> 'sales' ->> 'k1') || ' ' || (p -> 'sales' ->> 'c30')
           from (select current_setting('test.preview')::jsonb as p) x),
  '1200.00 216.00 216.00', 'Sales book: base 1,200.00 at 18% in box 12, VAT 216.00 in K1 and box 30');
select is((select (p -> 'purchases' ->> 'c43') || ' ' || (p -> 'purchases' ->> 'c45') || ' ' || (p -> 'purchases' ->> 'k1')
                  || ' ' || (p -> 'purchases' ->> 'k2') || ' ' || (p -> 'purchases' ->> 'c67')
           from (select current_setting('test.preview')::jsonb as p) x),
  '100.00 50.00 18.00 4.00 22.00', 'Purchase book: 100.00 in box 43, 50.00 in box 45, K1 18.00, K2 4.00, box 67 22.00');
select is((select count(*)::int from public.vat_sales_book where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 10)
          || ' ' || (select count(*)::int from public.vat_purchase_book where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 10),
  '2 2', 'One row per document: two sales (the invoice and the cash sale), two purchases');
select lives_ok($$select public.file_vat_return(pg_temp.october(), 'EDI-2026-10-0001')$$, 'October is filed with its EDI number');
select is((select vat_due::text from public.vat_returns where period_id = pg_temp.october()), '194.00',
  'The filed return keeps VAT due 194.00');

-- ---------------------------------------------------------------------------
-- B gets nothing of it
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"4a000000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from public.vat_sales_book where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.vat_purchase_book where company_id = current_setting('test.furra')::uuid)
          + (select count(*)::int from public.vat_returns where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s VAT book rows or returns');

select * from finish();
rollback;
