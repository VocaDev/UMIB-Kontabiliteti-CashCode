-- Kontix #125: the VAT books vat_sales_book and vat_purchase_book. Each column in ATK's order, each
-- amount in its column, a Storno as a negative row, the reverse charge in both books, and totals that
-- match the VAT due of the Muaji screen. A reader sees only their own companies.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

-- ---------------------------------------------------------------------------
-- Rights and the column order
-- ---------------------------------------------------------------------------
select ok(not has_table_privilege('anon', 'public.vat_sales_book', 'select')
  and not has_table_privilege('anon', 'public.vat_purchase_book', 'select')
  and not has_table_privilege('anon', 'public.vat_book_lines', 'select')
  and not has_table_privilege('anon', 'public.vat_book_documents', 'select'),
  'anon reads no VAT book');
select ok(has_table_privilege('authenticated', 'public.vat_sales_book', 'select')
  and has_table_privilege('authenticated', 'public.vat_purchase_book', 'select'),
  'A signed-in user may read the VAT books');
select ok(not has_table_privilege('authenticated', 'public.vat_sales_book', 'insert')
  and not has_table_privilege('authenticated', 'public.vat_purchase_book', 'update'),
  'Nobody writes a VAT book');
select is((select count(*)::int from pg_class
           where oid in ('public.vat_sales_book'::regclass, 'public.vat_purchase_book'::regclass,
                         'public.vat_book_lines'::regclass, 'public.vat_book_documents'::regclass)
             and 'security_invoker=true' = any (reloptions)), 4,
  'All four views are security_invoker, so RLS of the reader applies');

select is((select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
           where table_schema = 'public' and table_name = 'vat_sales_book'),
  'company_id,entry_id,entry_date,year,month,quarter,document_no,partner_name,partner_nui,partner_vat_number,'
  || 'c9,c10a,c10b,c10c,c10,c11,c12,c16,c20,c24,c28,k1,c14,c18,c22,c26,k2,c30',
  'The sales book has the ATK columns in ATK''s order');
select is((select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
           where table_schema = 'public' and table_name = 'vat_purchase_book'),
  'company_id,entry_id,entry_date,year,month,quarter,document_no,partner_name,partner_nui,partner_vat_number,'
  || 'c31,c32,c33,c34,c35,c39,c43,c47,c53,c57,c61,c65,k1,c37,c41,c45,c49,c51,c55,c59,c63,k2,c67',
  'The purchase book has the ATK columns in ATK''s order');

-- ---------------------------------------------------------------------------
-- Fixture: A is admin of a VAT-registered company, B of another one
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('c1250000-0000-0000-0000-00000000000a', 'a@vat-books.test'),
  ('c1250000-0000-0000-0000-00000000000b', 'b@vat-books.test');

-- One journal line of company A, by account code.
create function pg_temp.l(p_code text, p_debit text, p_credit text, p_vat text default null,
                          p_role text default null, p_partner uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'account_id', (select id from public.accounts where company_id = current_setting('test.a')::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'partner_id', p_partner,
    'vat_code_id', (select id from public.vat_codes where code = p_vat), 'vat_role', p_role))
$$;

-- The books' VAT, sales minus purchases, is the VAT due of the Muaji screen (getVatDue): credit -
-- debit of every tax line except the non-deductible ones.
create function pg_temp.vat_due(p_company uuid, p_month int) returns numeric language sql as $$
  select coalesce(sum(l.credit - l.debit), 0)
  from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
  join public.vat_codes c on c.id = l.vat_code_id
  where l.company_id = p_company and l.vat_role = 'tax' and c.code <> 'in_no_credit'
    and extract(month from e.entry_date) = p_month and extract(year from e.entry_date) = 2026
$$;
create function pg_temp.books_due(p_company uuid, p_month int) returns numeric language sql as $$
  select coalesce((select sum(c30) from public.vat_sales_book where company_id = p_company and year = 2026 and month = p_month), 0)
       - coalesce((select sum(c67) from public.vat_purchase_book where company_id = p_company and year = 2026 and month = p_month), 0)
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1250000-0000-0000-0000-00000000000b"}', true);
select set_config('test.b', public.create_company('Market B', null, null, true, '330000099', 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"c1250000-0000-0000-0000-00000000000a"}', true);
select set_config('test.a', public.create_company('Furra A', '810000000', null, true, '330000000', 2026)::text, true);

insert into public.partners (id, company_id, name, nui, vat_number, kind) values
  ('c1250000-0000-0000-0000-0000000000c1', current_setting('test.a')::uuid, 'Klienti Alfa', '810000001', '330000001', 'customer'),
  ('c1250000-0000-0000-0000-0000000000c2', current_setting('test.a')::uuid, 'Furnitori Beta', '810000002', null, 'supplier');


-- E1 RK-2026-0001: a sale at 18%
select set_config('test.e1', public.post_entry(current_setting('test.a')::uuid, '2026-10-05', 'Shitje 18%', jsonb_build_array(
  pg_temp.l('2410', '118.00', null, null, null, 'c1250000-0000-0000-0000-0000000000c1'),
  pg_temp.l('7010', null, '100.00', 'out_18', 'base'),
  pg_temp.l('4720', null, '18.00', 'out_18', 'tax')), 'manual')::text, true);
-- E2 RK-2026-0002: a sale at 8%, an export, a service abroad and an exempt sale with credit, on one entry
select set_config('test.e2', public.post_entry(current_setting('test.a')::uuid, '2026-10-06', 'Shitje 8% dhe eksport', jsonb_build_array(
  pg_temp.l('2410', '304.00', null, null, null, 'c1250000-0000-0000-0000-0000000000c1'),
  pg_temp.l('7010', null, '50.00', 'out_8', 'base'),
  pg_temp.l('4720', null, '4.00', 'out_8', 'tax'),
  pg_temp.l('7020', null, '200.00', 'out_export', 'base'),
  pg_temp.l('7020', null, '30.00', 'out_services_abroad', 'base'),
  pg_temp.l('7090', null, '20.00', 'out_exempt_credit', 'base')), 'manual')::text, true);
-- E3 RK-2026-0003: a domestic purchase at 18%
select set_config('test.e3', public.post_entry(current_setting('test.a')::uuid, '2026-10-07', 'Blerje 18%', jsonb_build_array(
  pg_temp.l('6820', '100.00', null, 'in_18', 'base'),
  pg_temp.l('4710', '18.00', null, 'in_18', 'tax'),
  pg_temp.l('4010', null, '118.00', null, null, 'c1250000-0000-0000-0000-0000000000c2')), 'manual')::text, true);
-- E4 RK-2026-0004: a service bought abroad, reverse charge
select set_config('test.e4', public.post_entry(current_setting('test.a')::uuid, '2026-10-08', 'Shërbim nga jashtë', jsonb_build_array(
  pg_temp.l('6820', '100.00', null, 'rc_services_abroad', 'base'),
  pg_temp.l('4710', '18.00', null, 'rc_services_abroad', 'tax'),
  pg_temp.l('4720', null, '18.00', 'rc_services_abroad', 'tax'),
  pg_temp.l('4010', null, '100.00', null, null, 'c1250000-0000-0000-0000-0000000000c2')), 'manual')::text, true);
-- E5: no VAT at all
select public.post_entry(current_setting('test.a')::uuid, '2026-10-09', 'Pa TVSH', jsonb_build_array(
  pg_temp.l('2610', '10.00', null), pg_temp.l('7090', null, '10.00')), 'manual');
-- E6 and E7: Storno of the sale and of the reverse charge
select set_config('test.e6', public.reverse_entry(current_setting('test.e1')::uuid, '2026-10-20', 'Gabim')::text, true);
select set_config('test.e7', public.reverse_entry(current_setting('test.e4')::uuid, '2026-10-21', 'Gabim')::text, true);
-- E8: a sale in November
select public.post_entry(current_setting('test.a')::uuid, '2026-11-03', 'Shitje nëntor', jsonb_build_array(
  pg_temp.l('2410', '59.00', null), pg_temp.l('7010', null, '50.00', 'out_18', 'base'),
  pg_temp.l('4720', null, '9.00', 'out_18', 'tax')), 'manual');

-- ---------------------------------------------------------------------------
-- The sales book of October
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.vat_sales_book where company_id = current_setting('test.a')::uuid
           and year = 2026 and month = 10), 5,
  'With the Storno of the reverse charge, October''s sales book has 5 rows');
select is((select (c12, k1, c30, c14, k2, c11)::text from public.vat_sales_book where entry_id = current_setting('test.e1')::uuid),
  '(100.00,18.00,18.00,0,0,0)', 'The 18% sale: 100.00 in column 12, its VAT 18.00 in K1 and 30');
select is((select (document_no, partner_name, partner_nui, partner_vat_number, entry_date)::text
           from public.vat_sales_book where entry_id = current_setting('test.e1')::uuid),
  '(RK-2026-0001,"Klienti Alfa",810000001,330000001,2026-10-05)',
  'The row has the entry number, the buyer''s name, NUI and VAT number, and the date');
select is((select (c12, c14, k2, c11, c30)::text from public.vat_sales_book where entry_id = current_setting('test.e2')::uuid),
  '(0,50.00,4.00,200.00,4.00)', 'The 8% sale is in 14 and K2, the export in 11, and 30 is K1 + K2');
select is((select (c28, k1, c30, c12)::text from public.vat_sales_book where entry_id = current_setting('test.e4')::uuid),
  '(100.00,18.00,18.00,0)', 'The reverse charge: its base in 28 and the output VAT in K1');
select is((select (c12, k1, c30, document_no)::text from public.vat_sales_book where entry_id = current_setting('test.e6')::uuid),
  '(-100.00,-18.00,-18.00,RK-2026-0006)', 'The Storno of the sale is a negative row');
select is((select (c28, k1, c30)::text from public.vat_sales_book where entry_id = current_setting('test.e7')::uuid),
  '(-100.00,-18.00,-18.00)', 'The Storno of the reverse charge is negative in the sales book too');
select is((select (sum(c12), sum(c28), sum(k1), sum(k2), sum(c30))::text from public.vat_sales_book
           where company_id = current_setting('test.a')::uuid and month = 10),
  '(0.00,0.00,0.00,4.00,4.00)', 'October''s sales book adds up: only the 8% sale is left');
select is((select (c10a, c10c, c10, c10b)::text from public.vat_sales_book where entry_id = current_setting('test.e2')::uuid),
  '(30.00,20.00,50.00,0)', 'The service abroad is in 10a, the exempt sale with credit in 10c, and 10 = 10a + 10b + 10c');
select is((select (c9, c16, c20, c24, c18, c22, c26)::text from public.vat_sales_book
           where entry_id = current_setting('test.e2')::uuid),
  '(0,0,0,0,0,0,0)', 'Columns with no VAT code on the entry are 0');
select is((select (year, month, quarter, c12, k1)::text from public.vat_sales_book
           where company_id = current_setting('test.a')::uuid and month = 11),
  '(2026,11,4,50.00,9.00)', 'The November sale is in November, quarter 4');

-- ---------------------------------------------------------------------------
-- The purchase book of October
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.vat_purchase_book where company_id = current_setting('test.a')::uuid and month = 10), 3,
  'October''s purchase book has 3 rows: the purchase, the reverse charge and its Storno');
select is((select (c43, k1, c67, document_no, partner_name, partner_nui, partner_vat_number)::text
           from public.vat_purchase_book where entry_id = current_setting('test.e3')::uuid),
  '(100.00,18.00,18.00,RK-2026-0003,"Furnitori Beta",810000002,)',
  'The 18% purchase: 100.00 in column 43, its VAT in K1 and 67, and the supplier');
select is((select (c65, k1, c67, c43)::text from public.vat_purchase_book where entry_id = current_setting('test.e4')::uuid),
  '(100.00,18.00,18.00,0)', 'The reverse charge: its base in 65 and the input VAT in K1');
select is((select (c65, k1, c67)::text from public.vat_purchase_book where entry_id = current_setting('test.e7')::uuid),
  '(-100.00,-18.00,-18.00)', 'The Storno of the reverse charge is negative in the purchase book');
select is((select count(*)::int from public.vat_purchase_book where entry_id in
           (current_setting('test.e1')::uuid, current_setting('test.e2')::uuid, current_setting('test.e6')::uuid)), 0,
  'No sale is in the purchase book');
select is((select count(*)::int from public.vat_sales_book where entry_id = current_setting('test.e3')::uuid), 0,
  'The domestic purchase is not in the sales book');
select is((select count(*)::int from public.vat_book_lines b join public.journal_entries e on e.id = b.entry_id
           where e.description = 'Pa TVSH'), 0, 'An entry without VAT is in no book');

select is(pg_temp.books_due(current_setting('test.a')::uuid, 10), -14.00::numeric,
  'October: sales VAT 4.00 minus purchase VAT 18.00 is -14.00');
select is(pg_temp.books_due(current_setting('test.a')::uuid, 10), pg_temp.vat_due(current_setting('test.a')::uuid, 10),
  'October''s books match the VAT due on the screen');

-- ---------------------------------------------------------------------------
-- An invoice's entry shows the invoice number
-- ---------------------------------------------------------------------------
reset role;
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('c1250000-0000-0000-0000-0000000000f1', current_setting('test.a')::uuid, 'sales',
   'c1250000-0000-0000-0000-0000000000c1', 'draft-1', '2026-10-25');
select set_config('test.e9', public.ledger_post_entry(current_setting('test.a')::uuid, '2026-10-25', 'Faturë SH-2026-0001',
  jsonb_build_array(pg_temp.l('2410', '23.60', null, null, null, 'c1250000-0000-0000-0000-0000000000c1'),
                    pg_temp.l('7010', null, '20.00', 'out_18', 'base'), pg_temp.l('4720', null, '3.60', 'out_18', 'tax')),
  'invoice', 'c1250000-0000-0000-0000-0000000000f1')::text, true);
update public.invoices set number = 'SH-2026-0001', status = 'posted', entry_id = current_setting('test.e9')::uuid
  where id = 'c1250000-0000-0000-0000-0000000000f1';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1250000-0000-0000-0000-00000000000a"}', true);
select is((select (document_no, c12, k1)::text from public.vat_sales_book where entry_id = current_setting('test.e9')::uuid),
  '(SH-2026-0001,20.00,3.60)', 'An invoice''s row has the invoice number, not the entry number');
select is(pg_temp.books_due(current_setting('test.a')::uuid, 10), pg_temp.vat_due(current_setting('test.a')::uuid, 10),
  'With the invoice, October''s books still match the screen');

-- ---------------------------------------------------------------------------
-- A bill the AI read has the supplier's number (#330); without one, the entry number stays
-- ---------------------------------------------------------------------------
reset role;
insert into public.entry_drafts (id, company_id, source, entry_date, description, partner_id, grp, ai_fields)
select v.id::uuid, current_setting('test.a')::uuid, 'ai', '2026-10-26', 'Furnitori Beta', 'c1250000-0000-0000-0000-0000000000c2',
       'decide', jsonb_build_object('fields', jsonb_build_object('document_number', v.number, 'supplier_name', 'Furnitori Beta'))
from (values ('c1250000-0000-0000-0000-0000000000d1', ' ER-2026-7731 '), ('c1250000-0000-0000-0000-0000000000d2', null)) as v (id, number);
insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, vat_code_id, vat_role)
select d.id, d.company_id, n, (select a.id from public.accounts a where a.company_id = d.company_id and a.code = v.code),
       case when n = 3 then d.partner_id end, dr, cr, (select c.id from public.vat_codes c where c.code = vat), role
from public.entry_drafts d
cross join (values (1, '6820', 10.00, 0, 'in_18', 'base'), (2, '4710', 1.80, 0, 'in_18', 'tax'), (3, '4010', 0, 11.80, null, null))
  as v (n, code, dr, cr, vat, role)
where d.id in ('c1250000-0000-0000-0000-0000000000d1', 'c1250000-0000-0000-0000-0000000000d2');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1250000-0000-0000-0000-00000000000a"}', true);
select set_config('test.d1', public.post_draft('c1250000-0000-0000-0000-0000000000d1')::text, true);
select set_config('test.d2', public.post_draft('c1250000-0000-0000-0000-0000000000d2')::text, true);
select is((select (document_no, partner_nui, c43, k1)::text from public.vat_purchase_book where entry_id = current_setting('test.d1')::uuid),
  '(ER-2026-7731,810000002,10.00,1.80)', 'A bill read from a photo has the number on the bill');
select is((select b.document_no from public.vat_purchase_book b where b.entry_id = current_setting('test.d2')::uuid),
  (select e.entry_no from public.journal_entries e where e.id = current_setting('test.d2')::uuid),
  'A bill without a number has the entry number');
select is(pg_temp.books_due(current_setting('test.a')::uuid, 10), pg_temp.vat_due(current_setting('test.a')::uuid, 10),
  'With both bills, October''s books still match the screen');

-- ---------------------------------------------------------------------------
-- B sees nothing of A
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"c1250000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from public.vat_sales_book), 0, 'B sees no row of A''s sales book');
select is((select count(*)::int from public.vat_purchase_book), 0, 'B sees no row of A''s purchase book');
select is((select count(*)::int from public.vat_book_lines), 0, 'B sees no VAT line of A');
select is((select count(*)::int from public.vat_book_documents), 0, 'B sees no document of A');
select is(pg_temp.books_due(current_setting('test.a')::uuid, 10), 0::numeric, 'B gets 0 for A''s VAT');

-- An owner (CEO) of A reads the books.
reset role;
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.a')::uuid, 'c1250000-0000-0000-0000-00000000000b', 'owner');
set local role authenticated;
select is((select count(*)::int from public.vat_sales_book where company_id = current_setting('test.a')::uuid), 7,
  'Once B is A''s owner, B reads A''s 7 sales rows');

-- ---------------------------------------------------------------------------
-- Every company in the database, the seed's demo month included: the books match the screen
-- ---------------------------------------------------------------------------
reset role;
select is((select count(*)::int from (select distinct company_id, extract(month from entry_date)::int as m
                                      from public.journal_entries where extract(year from entry_date) = 2026) x
           where pg_temp.books_due(x.company_id, x.m) <> pg_temp.vat_due(x.company_id, x.m)), 0,
  'For every company and month of 2026, the books'' VAT is the VAT due on the screen');
select ok((select count(*) from public.vat_sales_book s join public.companies c on c.id = s.company_id
           where c.name = 'Arberia Tech Sh.p.k.' and s.month = 10) > 0
          or not exists (select 1 from public.companies where name = 'Arberia Tech Sh.p.k.'),
  'The demo company Arberia Tech has October rows in its sales book (when the seed is loaded)');
select is((select count(*)::int from public.vat_sales_book s
           where (s.c12 + s.c14 + s.c11 + s.c10 + s.c9 + s.c28) = 0 and s.k1 = 0 and s.k2 = 0), 0,
  'No sales row is all zeros');

select * from finish();
rollback;
