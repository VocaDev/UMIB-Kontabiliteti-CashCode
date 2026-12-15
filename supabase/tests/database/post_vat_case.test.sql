-- Kontix #217, part 2: post_vat_case posts a VAT special case through ledger_post_entry, and the VAT books
-- carry it in ATK's columns. The checks of the case itself are in vat_case_preview.test.sql.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- Fixture. A is admin of Furra (VAT-registered), O the owner of Furra, B admin of Drini. create_company
-- makes the chart, the posting accounts and the 2026 months. September is sealed, November's VAT is filed.
insert into auth.users (id, email) values
  ('9d000000-0000-0000-0000-00000000000a', 'a@test.kontix'),
  ('9d000000-0000-0000-0000-00000000000b', 'b@test.kontix'),
  ('9d000000-0000-0000-0000-00000000000c', 'o@test.kontix');

select set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.drini', public.create_company('Drini Trade', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '9d000000-0000-0000-0000-00000000000c', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;
insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, boxes)
select current_setting('test.furra')::uuid, p.id, 'EDI-2026-11', 0, 0, 0, '{}'
from public.periods p where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month = 11;

create function pg_temp.acct(p_company text, p_code text) returns uuid language sql as $$
  select id from public.accounts where company_id = current_setting(p_company)::uuid and code = p_code;
$$;
-- The arguments in the function's order, with accounts by code.
create function pg_temp.post(p_request uuid, p_company text, p_code text, p_date date, p_amount text, p_account text,
                             p_counter text, p_paid text default null, p_nui text default null,
                             p_reason text default null, p_doc text default 'DOC-1', p_partner text default 'Partner')
returns uuid language sql as $$
  select public.post_vat_case(current_setting(p_company)::uuid, p_code, p_date, p_doc, p_partner, p_nui, p_reason,
    p_amount, pg_temp.acct(p_company, p_account), pg_temp.acct(p_company, p_counter), pg_temp.acct(p_company, p_paid),
    p_request);
$$;
-- An entry's lines as "code debit/credit vat_code role", in line order.
create function pg_temp.lines(p_entry uuid) returns text[] language sql as $$
  select array_agg(a.code || ' ' || l.debit::text || '/' || l.credit::text || ' ' || coalesce(c.code, '-') || ' '
                   || coalesce(l.vat_role, '-') order by l.line_no)
  from public.journal_lines l join public.accounts a on a.id = l.account_id
  left join public.vat_codes c on c.id = l.vat_code_id where l.entry_id = p_entry;
$$;
grant execute on function pg_temp.acct(text, text), pg_temp.lines(uuid) to authenticated;
grant execute on function pg_temp.post(uuid, text, text, date, text, text, text, text, text, text, text, text) to authenticated;

create temp table ids (name text primary key, id uuid);
grant select, insert on ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-00000000000a"}', true);

-- ---- 1. A service bought abroad: 1,000.00 of ads from Meta, the reverse charge ----
select lives_ok($$insert into ids values ('rc', pg_temp.post('aaaaaaaa-0000-0000-0000-000000000001', 'test.furra',
  'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020', p_doc => 'FB-2026-10', p_partner => 'Meta Platforms Ireland'))$$,
  'The admin posts the service');
select is((select array[source, description, source_id::text] from public.journal_entries where id = (select id from ids where name = 'rc')),
  array['vat_case', 'Shërbim nga jashtë · Meta Platforms Ireland · FB-2026-10', 'aaaaaaaa-0000-0000-0000-000000000001'],
  'One entry, source vat_case, the request id as its source');
select is(pg_temp.lines((select id from ids where name = 'rc')),
  array['6830 1000.00/0.00 rc_services_abroad base', '4020 0.00/1000.00 - -',
        '4710 180.00/0.00 rc_services_abroad tax', '4720 0.00/180.00 rc_services_abroad tax'],
  'The service and the supplier; 180.00 VAT deductible and due, with the reverse-charge code');
select is((select array[kind, document_no, partner_name, coalesce(partner_nui, '-'), base::text, vat::text]
           from public.vat_cases where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  array['reverse_charge', 'FB-2026-10', 'Meta Platforms Ireland', '-', '1000.00', '180.00'], 'The case is kept with its document');
select is((select array[document_no, partner_name, coalesce(partner_nui, '-'), c28::text, k1::text, c30::text]
           from public.vat_sales_book where entry_id = (select id from ids where name = 'rc')),
  array['FB-2026-10', 'Meta Platforms Ireland', '-', '1000.00', '180.00', '180.00'],
  'Sales book: column 28 1,000.00 and 180.00 VAT due, with the invoice number and the supplier');
select is((select array[document_no, c65::text, k1::text, c67::text, c43::text]
           from public.vat_purchase_book where entry_id = (select id from ids where name = 'rc')),
  array['FB-2026-10', '1000.00', '180.00', '180.00', '0'], 'Purchase book: column 65 1,000.00 and 180.00 deductible');
select throws_ok($$select pg_temp.post('aaaaaaaa-0000-0000-0000-000000000001', 'test.furra', 'rc_services_abroad',
  '2026-10-15', '1000.00', '6830', '4020')$$, 'P0001', 'KX010', 'The same request again posts nothing: KX010');

-- ---- 2. Goods imported: DUD 2026/MIT/04417, 1,850.00 customs value, import VAT paid from the bank ----
select lives_ok($$insert into ids values ('imp', pg_temp.post('aaaaaaaa-0000-0000-0000-000000000002', 'test.furra',
  'in_import_18', '2026-10-20', '1850.00', '2100', '4020', '2610', p_doc => '2026/MIT/04417', p_partner => 'Hefe GmbH'))$$,
  'The admin posts the import');
select is(pg_temp.lines((select id from ids where name = 'imp')),
  array['2100 1850.00/0.00 in_import_18 base', '4020 0.00/1850.00 - -', '4710 333.00/0.00 in_import_18 tax', '2610 0.00/333.00 - -'],
  'The goods and the supplier; the import VAT 333.00 deductible, paid from the bank');
select is((select array[document_no, partner_name, coalesce(partner_nui, '-'), c35::text, k1::text, c67::text]
           from public.vat_purchase_book where entry_id = (select id from ids where name = 'imp')),
  array['2026/MIT/04417', 'Hefe GmbH', '-', '1850.00', '333.00', '333.00'],
  'Purchase book: column 35 with the DUD number and no NUI, so the export writes 8');
select is((select count(*)::int from public.vat_sales_book where entry_id = (select id from ids where name = 'imp')), 0,
  'An import isn''t in the sales book');

-- ---- 3. Sales without VAT, with their reason ----
select lives_ok($$insert into ids values ('exp', pg_temp.post('aaaaaaaa-0000-0000-0000-000000000003', 'test.furra',
  'out_export', '2026-10-25', '500.00', '7010', '2420', p_reason => 'Eksport në Shqipëri', p_doc => 'F-2026-031',
  p_partner => 'Alba Market'))$$, 'The admin posts an export');
select is(pg_temp.lines((select id from ids where name = 'exp')),
  array['2420 500.00/0.00 - -', '7010 0.00/500.00 out_export base'], 'The customer and the sale, no VAT line');
select is((select array[document_no, c11::text, k1::text, c30::text] from public.vat_sales_book
           where entry_id = (select id from ids where name = 'exp')),
  array['F-2026-031', '500.00', '0', '0'], 'Sales book: column 11, no VAT');
select is((select reason from public.vat_cases where id = 'aaaaaaaa-0000-0000-0000-000000000003'), 'Eksport në Shqipëri',
  'The reason is kept');
select lives_ok($$insert into ids values ('ex9', pg_temp.post('aaaaaaaa-0000-0000-0000-000000000004', 'test.furra',
  'out_exempt', '2026-10-26', '300.00', '7020', '2650', null, '811234567', 'Shërbim i liruar', 'F-2026-032', 'Klinika Shëndeti'))$$,
  'and an exempt sale to a buyer with a NUI');
select is((select array[partner_nui, c9::text] from public.vat_sales_book where entry_id = (select id from ids where name = 'ex9')),
  array['811234567', '300.00'], 'Sales book: column 9 with the buyer''s NUI');

-- ---- Months ----
select throws_ok($$select pg_temp.post('aaaaaaaa-0000-0000-0000-000000000005', 'test.furra', 'rc_services_abroad',
  '2026-09-15', '1000.00', '6830', '4020')$$, 'P0001', 'KX004', 'A sealed month is refused: KX004');
select throws_ok($$select pg_temp.post('aaaaaaaa-0000-0000-0000-000000000006', 'test.furra', 'rc_services_abroad',
  '2026-11-15', '1000.00', '6830', '4020')$$, 'P0001', 'KX013', 'and a month whose VAT is filed: KX013');

-- ---- Roles and companies ----
select set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-00000000000c"}', true);
select throws_ok($$select pg_temp.post('aaaaaaaa-0000-0000-0000-000000000007', 'test.furra', 'rc_services_abroad',
  '2026-10-15', '1000.00', '6830', '4020')$$, 'P0001', 'KX006', 'The owner can''t post: KX006');
select is((select count(*)::int from public.vat_cases), 4, 'but reads Furra''s cases');
select set_config('request.jwt.claims', '{"sub":"9d000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select pg_temp.post('aaaaaaaa-0000-0000-0000-000000000008', 'test.furra', 'rc_services_abroad',
  '2026-10-15', '1000.00', '6830', '4020')$$, 'P0001', 'KX006', 'B can''t post for Furra: KX006');
select is((select count(*)::int from public.vat_cases) + (select count(*)::int from public.vat_purchase_book), 0,
  'B reads none of Furra''s cases or book rows');
select throws_ok($$select pg_temp.post('aaaaaaaa-0000-0000-0000-000000000001', 'test.drini', 'rc_services_abroad',
  '2026-10-15', '1000.00', '6830', '4020')$$, 'P0001', 'KX010', 'A request id Furra used can''t post in Drini: KX010');
select is((select count(*)::int from public.journal_entries), 0, 'and Drini''s entry was undone');
select throws_ok($$insert into public.vat_cases (id, company_id, entry_id, kind, vat_code_id, document_no, partner_name, base, vat)
  values (gen_random_uuid(), current_setting('test.drini')::uuid, gen_random_uuid(), 'import',
          (select id from public.vat_codes where code = 'in_import_18'), 'D', 'P', 1, 0.18)$$,
  '42501', null, 'Nobody writes vat_cases directly');

-- ---- The VAT due and append-only ----
reset role;
select is((select array[d ->> 'sales_vat', d ->> 'purchase_vat', d ->> 'vat_due', (d -> 'problems')::text]
           from public.vat_return_data(current_setting('test.furra')::uuid, 2026, 10) d),
  array['180.00', '513.00', '-333.00', '[]'],
  'October''s VAT: the reverse charge nets to zero (180 due, 180 deductible), the import''s 333 is deductible');
select throws_ok($$update public.vat_cases set vat = 0$$, 'P0001', 'KX011', 'A posted case never changes');
select throws_ok($$delete from public.vat_cases$$, 'P0001', 'KX011', 'and is never deleted');

select * from finish();
rollback;
