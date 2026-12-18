-- Kontix #353: the VAT books as PDF. request_export_pdf takes the kinds vat_sales and vat_purchases for a
-- month of a VAT-registered company; vat_book_pdf_data gives the worker that month's book and nothing
-- else, with the totals of the views the CSV and Excel files read.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.vat_book_pdf_data(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.vat_book_pdf_data(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.vat_book_pdf_data(uuid)', 'execute')
  and has_function_privilege('kontix_worker', 'public.vat_book_pdf_data(uuid)', 'execute'),
  'Only the worker reads a book to print');
select ok(not has_function_privilege('anon', 'public.request_export_pdf(uuid, text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.request_export_pdf(uuid, text, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.request_export_pdf(uuid, text, uuid)', 'execute'),
  'request_export_pdf keeps its rights');
select ok(not has_table_privilege('kontix_worker', 'public.vat_sales_book', 'select')
  and not has_table_privilege('kontix_worker', 'public.vat_purchase_book', 'select'),
  'The worker has no rights on the books themselves');

-- ---------------------------------------------------------------------------
-- Fixture: A is admin of Furra A and O its owner (CEO); B is admin of Market B, VAT-registered too, with a
-- sale in the same month; N is a company of A that isn't VAT-registered.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('e3530000-0000-0000-0000-00000000000a', 'a@vat-pdf.test'),
  ('e3530000-0000-0000-0000-00000000000b', 'b@vat-pdf.test'),
  ('e3530000-0000-0000-0000-00000000000c', 'o@vat-pdf.test');

create function pg_temp.l(p_company text, p_code text, p_debit text, p_credit text, p_vat text default null,
                          p_role text default null, p_partner uuid default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'account_id', (select id from public.accounts where company_id = current_setting(p_company)::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit, 'partner_id', p_partner,
    'vat_code_id', (select id from public.vat_codes where code = p_vat), 'vat_role', p_role))
$$;
create function pg_temp.month(p_company text, p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting(p_company)::uuid and year = 2026 and month = p_month
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3530000-0000-0000-0000-00000000000b"}', true);
select set_config('test.b', public.create_company('Market B', null, null, true, '330000099', 2026)::text, true);
select public.post_entry(current_setting('test.b')::uuid, '2026-10-05', 'Shitje e B', jsonb_build_array(
  pg_temp.l('test.b', '2410', '1180.00', null), pg_temp.l('test.b', '7010', null, '1000.00', 'out_18', 'base'),
  pg_temp.l('test.b', '4720', null, '180.00', 'out_18', 'tax')), 'manual');
select set_config('test.b_oct', pg_temp.month('test.b', 10)::text, true);

select set_config('request.jwt.claims', '{"sub":"e3530000-0000-0000-0000-00000000000a"}', true);
select set_config('test.n', public.create_company('Pa TVSH N', null, null, false, null, 2026)::text, true);
select set_config('test.a', public.create_company('Furra A', '810000000', null, true, '330000000', 2026)::text, true);
insert into public.partners (id, company_id, name, nui, vat_number, kind) values
  ('e3530000-0000-0000-0000-0000000000c1', current_setting('test.a')::uuid, 'Klienti Alfa', '810000001', '330000001', 'customer'),
  ('e3530000-0000-0000-0000-0000000000c2', current_setting('test.a')::uuid, 'Furnitori Beta', null, null, 'supplier');
select set_config('test.oct', pg_temp.month('test.a', 10)::text, true);
select set_config('test.feb', pg_temp.month('test.a', 2)::text, true);
select set_config('test.n_oct', pg_temp.month('test.n', 10)::text, true);

-- The first and the last day of October, and the days around them, which belong to other months.
select public.post_entry(current_setting('test.a')::uuid, '2026-09-30', 'Shitje shtator', jsonb_build_array(
  pg_temp.l('test.a', '2410', '59.00', null), pg_temp.l('test.a', '7010', null, '50.00', 'out_18', 'base'),
  pg_temp.l('test.a', '4720', null, '9.00', 'out_18', 'tax')), 'manual');
select public.post_entry(current_setting('test.a')::uuid, '2026-10-01', 'Shitje 18%', jsonb_build_array(
  pg_temp.l('test.a', '2410', '118.00', null, null, null, 'e3530000-0000-0000-0000-0000000000c1'),
  pg_temp.l('test.a', '7010', null, '100.00', 'out_18', 'base'),
  pg_temp.l('test.a', '4720', null, '18.00', 'out_18', 'tax')), 'manual');
select public.post_entry(current_setting('test.a')::uuid, '2026-10-31', 'Shitje 8%', jsonb_build_array(
  pg_temp.l('test.a', '2410', '54.00', null), pg_temp.l('test.a', '7010', null, '50.00', 'out_8', 'base'),
  pg_temp.l('test.a', '4720', null, '4.00', 'out_8', 'tax')), 'manual');
select public.post_entry(current_setting('test.a')::uuid, '2026-11-01', 'Shitje nëntor', jsonb_build_array(
  pg_temp.l('test.a', '2410', '23.60', null), pg_temp.l('test.a', '7010', null, '20.00', 'out_18', 'base'),
  pg_temp.l('test.a', '4720', null, '3.60', 'out_18', 'tax')), 'manual');
select public.post_entry(current_setting('test.a')::uuid, '2026-10-07', 'Blerje 18%', jsonb_build_array(
  pg_temp.l('test.a', '6820', '200.00', null, 'in_18', 'base'), pg_temp.l('test.a', '4710', '36.00', null, 'in_18', 'tax'),
  pg_temp.l('test.a', '4010', null, '236.00', null, null, 'e3530000-0000-0000-0000-0000000000c2')), 'manual');
reset role;
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.a')::uuid, 'e3530000-0000-0000-0000-00000000000c', 'owner');

-- ---------------------------------------------------------------------------
-- Asking for a book
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3530000-0000-0000-0000-00000000000a"}', true);
select set_config('test.sales', public.request_export_pdf(current_setting('test.a')::uuid, 'vat_sales', current_setting('test.oct')::uuid)::text, true);
select set_config('test.purchases', public.request_export_pdf(current_setting('test.a')::uuid, 'vat_purchases', current_setting('test.oct')::uuid)::text, true);
select set_config('test.empty', public.request_export_pdf(current_setting('test.a')::uuid, 'vat_sales', current_setting('test.feb')::uuid)::text, true);
select set_config('test.reports', public.request_export_pdf(current_setting('test.a')::uuid, 'reports', current_setting('test.oct')::uuid)::text, true);
select is((select string_agg(export_kind || ' ' || status, ', ' order by export_kind) from public.jobs
           where id in (current_setting('test.sales')::uuid, current_setting('test.purchases')::uuid)),
  'vat_purchases queued, vat_sales queued', 'Each book of October is a job of its own');
select is(public.request_export_pdf(current_setting('test.a')::uuid, 'vat_sales', current_setting('test.oct')::uuid)::text,
  current_setting('test.sales'), 'Asking again while it waits gives the same job');
select is((select data ->> 'kind' from public.audit_log where entity = 'jobs' and action = 'export_pdf'
           and entity_id = current_setting('test.sales')::uuid), 'vat_sales', 'The request is in the audit log');
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'vat', current_setting('test.oct')::uuid)$$,
  '22023', null, 'An unknown kind is still refused');
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'vat_sales', current_setting('test.b_oct')::uuid)$$,
  'P0001', 'KX006', 'A can''t ask for a month of B''s company');
select throws_ok($$select public.request_export_pdf(current_setting('test.n')::uuid, 'vat_sales', current_setting('test.n_oct')::uuid)$$,
  'P0001', 'KX006', 'A company that isn''t VAT-registered has no VAT books');
select set_config('request.jwt.claims', '{"sub":"e3530000-0000-0000-0000-00000000000c"}', true);
select lives_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'vat_purchases', current_setting('test.feb')::uuid)$$,
  'The owner (CEO) may ask too, as for the other exports');
select set_config('request.jwt.claims', '{"sub":"e3530000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'vat_sales', current_setting('test.oct')::uuid)$$,
  'P0001', 'KX006', 'B can''t ask for A''s book');
select throws_ok($$select public.request_export_pdf(current_setting('test.b')::uuid, 'vat_sales', current_setting('test.oct')::uuid)$$,
  'P0001', 'KX006', 'B can''t ask for A''s month under B''s own company');

-- ---------------------------------------------------------------------------
-- The worker reads one book, for a running job only
-- ---------------------------------------------------------------------------
reset role;
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too
set local role kontix_worker;
select throws_ok($$select public.vat_book_pdf_data(current_setting('test.sales')::uuid)$$, 'P0001', 'KX006',
  'A queued job gives nothing: the worker must take it first');
update public.jobs set status = 'running' where id in (current_setting('test.sales')::uuid,
  current_setting('test.purchases')::uuid, current_setting('test.empty')::uuid, current_setting('test.reports')::uuid);
select set_config('test.sales_data', public.vat_book_pdf_data(current_setting('test.sales')::uuid)::text, true);
select set_config('test.purchases_data', public.vat_book_pdf_data(current_setting('test.purchases')::uuid)::text, true);
select throws_ok($$select public.vat_book_pdf_data(current_setting('test.reports')::uuid)$$, 'P0001', 'KX006',
  'A job of another kind gives no book');
select throws_ok($$select public.export_pdf_data(current_setting('test.sales')::uuid)$$, 'P0001', 'KX006',
  'export_pdf_data gives nothing for a VAT book');
select is((select (d ->> 'kind', d ->> 'year', d ->> 'month', d -> 'company' ->> 'name', d -> 'company' ->> 'vat_number')::text
           from (select current_setting('test.sales_data')::jsonb as d) x),
  '(vat_sales,2026,10,"Furra A",330000000)', 'The sales book: the kind, the month and the company');
select is((select string_agg((r ->> 'entry_date') || ' ' || (r ->> 'document_no') || ' ' || coalesce(r ->> 'partner_name', '-') || ' '
             || coalesce(r ->> 'partner_nui', '-') || ' ' || (r ->> 'c12') || ' ' || (r ->> 'c14') || ' ' || (r ->> 'c30'), ' | ' order by n)
           from jsonb_array_elements(current_setting('test.sales_data')::jsonb -> 'rows') with ordinality as x(r, n)),
  '2026-10-01 RK-2026-0002 Klienti Alfa 810000001 100.00 0 18.00 | 2026-10-31 RK-2026-0003 - - 0 50.00 4.00',
  'Only October, from its first to its last day, in date order, and none of B''s rows');
select is((select (r ->> 'document_no', r ->> 'partner_name', r ->> 'c43', r ->> 'k1', r ->> 'c67')::text
           from jsonb_array_elements(current_setting('test.purchases_data')::jsonb -> 'rows') r),
  '(RK-2026-0005,"Furnitori Beta",200.00,36.00,36.00)', 'The purchase book has the purchase');
select ok((select bool_and(jsonb_typeof(v.value) in ('string', 'null'))
           from jsonb_array_elements(current_setting('test.sales_data')::jsonb -> 'rows') r, jsonb_each(r) v),
  'Every value is text, so an amount is never read as a float');
select is(public.vat_book_pdf_data(current_setting('test.empty')::uuid) -> 'rows', '[]'::jsonb, 'An empty month has no rows');

-- The member's own read, the one of the CSV and Excel files, has the same totals.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3530000-0000-0000-0000-00000000000a"}', true);
select is((select (sum((r ->> 'c12')::numeric), sum((r ->> 'c14')::numeric), sum((r ->> 'k1')::numeric), sum((r ->> 'k2')::numeric),
                   sum((r ->> 'c30')::numeric))::text from jsonb_array_elements(current_setting('test.sales_data')::jsonb -> 'rows') r),
  (select (sum(c12), sum(c14), sum(k1), sum(k2), sum(c30))::text from public.vat_sales_book
   where company_id = current_setting('test.a')::uuid and entry_date between '2026-10-01' and '2026-10-31'),
  'The sales totals are those of the book the member downloads');
select is((select (sum((r ->> 'c43')::numeric), sum((r ->> 'k1')::numeric), sum((r ->> 'c67')::numeric))::text
           from jsonb_array_elements(current_setting('test.purchases_data')::jsonb -> 'rows') r),
  (select (sum(c43), sum(k1), sum(c67))::text from public.vat_purchase_book
   where company_id = current_setting('test.a')::uuid and entry_date between '2026-10-01' and '2026-10-31'),
  'The purchase totals too');

-- ---------------------------------------------------------------------------
-- After the job
-- ---------------------------------------------------------------------------
reset role;
set local role kontix_worker;
update public.jobs set status = 'done' where id = current_setting('test.sales')::uuid;
select throws_ok($$select public.vat_book_pdf_data(current_setting('test.sales')::uuid)$$, 'P0001', 'KX006', 'A done job gives nothing');
reset role;
select throws_ok($$insert into public.jobs (company_id, type, export_kind, target_id)
  values (current_setting('test.a')::uuid, 'export_pdf', 'ledger', current_setting('test.oct')::uuid)$$,
  '23514', null, 'The table still refuses a kind it doesn''t know');

select * from finish();
rollback;
