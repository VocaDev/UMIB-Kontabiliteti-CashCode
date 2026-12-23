-- Kontix #125: PDF exports. request_export_pdf queues an export_pdf job for a member's own month or
-- posted invoice; export_pdf_data gives the worker what to print for a running job and nothing else;
-- the private bucket "exports" is read by members only.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

-- ---------------------------------------------------------------------------
-- Rights and the bucket
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.request_export_pdf(uuid, text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.request_export_pdf(uuid, text, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.request_export_pdf(uuid, text, uuid)', 'execute'),
  'Only signed-in users ask for a PDF');
select ok(not has_function_privilege('anon', 'public.export_pdf_data(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.export_pdf_data(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.export_pdf_data(uuid)', 'execute')
  and has_function_privilege('kontix_worker', 'public.export_pdf_data(uuid)', 'execute'),
  'Only the worker reads what to print');
select is((select (public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'exports'),
  '(f,10485760,{application/pdf})', 'The exports bucket is private, PDFs only, at most 10 MB');

-- ---------------------------------------------------------------------------
-- Fixture: A is admin of Furra A (a sale in September and one in October, a posted invoice and a
-- draft one), O is its owner (CEO), B is admin of Market B.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('e1250000-0000-0000-0000-00000000000a', 'a@export.test'),
  ('e1250000-0000-0000-0000-00000000000b', 'b@export.test'),
  ('e1250000-0000-0000-0000-00000000000c', 'o@export.test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1250000-0000-0000-0000-00000000000b"}', true);
select set_config('test.b', public.create_company('Market B', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"e1250000-0000-0000-0000-00000000000a"}', true);
select set_config('test.a', public.create_company('Furra A', '810000000', null, true, '330000000', 2026)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.a')::uuid, 'e1250000-0000-0000-0000-00000000000c', 'owner');
insert into public.partners (id, company_id, name, nui, address) values
  ('e1250000-0000-0000-0000-0000000000c1', current_setting('test.a')::uuid, 'Klienti Alfa', '810000001', 'Mitrovicë');
select set_config('test.sep', (select id::text from public.periods where company_id = current_setting('test.a')::uuid
  and year = 2026 and month = 9), true);
select set_config('test.oct', (select id::text from public.periods where company_id = current_setting('test.a')::uuid
  and year = 2026 and month = 10), true);

create function pg_temp.l(p_code text, p_debit text, p_credit text) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('debit', p_debit, 'credit', p_credit, 'account_id',
    (select id from public.accounts where company_id = current_setting('test.a')::uuid and code = p_code)))
$$;

-- A sale's lines carry their VAT code: VAT without one is refused (#385)
create function pg_temp.vat(p_role text) returns jsonb language sql as $$
  select jsonb_build_object('vat_code_id', (select id from public.vat_codes where code = 'out_18'), 'vat_role', p_role);
$$;
set local role authenticated;
select public.post_entry(current_setting('test.a')::uuid, '2026-09-10', 'Shitje shtator',
  jsonb_build_array(pg_temp.l('2610', '50.00', null), pg_temp.l('7010', null, '50.00')), 'manual');
select set_config('test.entry', public.post_entry(current_setting('test.a')::uuid, '2026-10-05', 'Shitje tetor',
  jsonb_build_array(pg_temp.l('2410', '118.00', null), pg_temp.l('7010', null, '100.00') || pg_temp.vat('base'), pg_temp.l('4720', null, '18.00') || pg_temp.vat('tax')),
  'manual')::text, true);
reset role;
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date, due_date, net_total, vat_total, gross_total)
values ('e1250000-0000-0000-0000-0000000000f1', current_setting('test.a')::uuid, 'sales',
        'e1250000-0000-0000-0000-0000000000c1', 'draft-1', '2026-10-05', '2026-10-20', 100, 18, 118),
       ('e1250000-0000-0000-0000-0000000000f2', current_setting('test.a')::uuid, 'sales',
        'e1250000-0000-0000-0000-0000000000c1', 'draft-2', '2026-10-06', null, 0, 0, 0);
insert into public.invoice_lines (invoice_id, company_id, line_no, description, quantity, unit_price, vat_rate_id, net, vat)
values ('e1250000-0000-0000-0000-0000000000f1', current_setting('test.a')::uuid, 1, 'Bukë', 2, 50,
        (select id from public.vat_rates where code = 'standard' order by valid_from desc limit 1), 100, 18);
-- A draft sale can't carry an SH- number (#167): the number is set when the invoice is marked posted.
update public.invoices set number = 'SH-2026-0001', status = 'posted', entry_id = current_setting('test.entry')::uuid
where id = 'e1250000-0000-0000-0000-0000000000f1';

-- ---------------------------------------------------------------------------
-- Asking for a PDF
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('test.job', public.request_export_pdf(current_setting('test.a')::uuid, 'reports',
  current_setting('test.oct')::uuid)::text, true);
select is((select (type, export_kind, status, target_id::text = current_setting('test.oct'), created_by::text)::text
           from public.jobs where id = current_setting('test.job')::uuid),
  '(export_pdf,reports,queued,t,e1250000-0000-0000-0000-00000000000a)', 'A queues the October reports');
select is(public.request_export_pdf(current_setting('test.a')::uuid, 'reports', current_setting('test.oct')::uuid)::text,
  current_setting('test.job'), 'Asking again while it waits gives the same job');
select is((select count(*)::int from public.audit_log where entity = 'jobs' and action = 'export_pdf'
           and entity_id = current_setting('test.job')::uuid), 1, 'The request is in the audit log once');
select set_config('test.invoice_job', public.request_export_pdf(current_setting('test.a')::uuid, 'invoice',
  'e1250000-0000-0000-0000-0000000000f1')::text, true);
select is((select export_kind from public.jobs where id = current_setting('test.invoice_job')::uuid), 'invoice',
  'A queues the PDF of a posted invoice');
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'invoice',
  'e1250000-0000-0000-0000-0000000000f2')$$, 'P0001', 'KX006', 'A draft invoice has no PDF');
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'invoice',
  current_setting('test.oct')::uuid)$$, 'P0001', 'KX006', 'A month is not an invoice');
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'ledger',
  current_setting('test.oct')::uuid)$$, '22023', null, 'An unknown kind is refused');
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'reports',
  (select id from public.periods where company_id = current_setting('test.b')::uuid limit 1))$$,
  'P0001', 'KX006', 'A can''t ask for a month of B''s company');
select throws_ok($$insert into public.jobs (company_id, type, export_kind, target_id)
  values (current_setting('test.a')::uuid, 'export_pdf', 'reports', current_setting('test.sep')::uuid)$$,
  '42501', null, 'A can''t write a job by hand');

select set_config('request.jwt.claims', '{"sub":"e1250000-0000-0000-0000-00000000000c"}', true);
select lives_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'reports', current_setting('test.sep')::uuid)$$,
  'The owner (CEO) may ask for the reports too');

select set_config('request.jwt.claims', '{"sub":"e1250000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'reports', current_setting('test.oct')::uuid)$$,
  'P0001', 'KX006', 'B can''t ask for A''s reports');
select throws_ok($$select public.request_export_pdf(current_setting('test.b')::uuid, 'reports', current_setting('test.oct')::uuid)$$,
  'P0001', 'KX006', 'B can''t ask for A''s month under B''s own company');
select is((select count(*)::int from public.jobs where company_id = current_setting('test.a')::uuid), 0,
  'B sees none of A''s jobs');

reset role;
select throws_ok($$select public.request_export_pdf(current_setting('test.a')::uuid, 'reports', current_setting('test.oct')::uuid)$$,
  'P0001', 'KX006', 'Nobody signed in, no export');
select throws_ok($$insert into public.jobs (company_id, type, target_id)
  values (current_setting('test.a')::uuid, 'export_pdf', current_setting('test.oct')::uuid)$$,
  '23514', null, 'An export_pdf job always says what it exports');
select throws_ok($$insert into public.jobs (company_id, type, export_kind, target_id)
  values (current_setting('test.a')::uuid, 'read_document', 'reports', current_setting('test.oct')::uuid)$$,
  '23514', null, 'Only an export_pdf job has an export kind');

-- ---------------------------------------------------------------------------
-- The worker reads what to print, for a running job only
-- ---------------------------------------------------------------------------
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;  -- for the pgTAP functions, rolled back too
set local role kontix_worker;
select throws_ok($$select public.export_pdf_data(current_setting('test.job')::uuid)$$, 'P0001', 'KX006',
  'A queued job gives nothing: the worker must take it first');
update public.jobs set status = 'running' where id in (current_setting('test.job')::uuid, current_setting('test.invoice_job')::uuid);
select set_config('test.reports', public.export_pdf_data(current_setting('test.job')::uuid)::text, true);
select is((select (r ->> 'kind', r ->> 'year', r ->> 'month', r -> 'company' ->> 'name', r -> 'company' ->> 'nui')::text
           from (select current_setting('test.reports')::jsonb as r) x),
  '(reports,2026,10,"Furra A",810000000)', 'The reports: the company and the month');
select is((select string_agg(a ->> 'code' || ' ' || (a ->> 'type') || ' ' || (a ->> 'opening') || ' ' || (a ->> 'debit') || ' '
                             || (a ->> 'credit'), ' | ' order by a ->> 'code')
           from jsonb_array_elements(current_setting('test.reports')::jsonb -> 'accounts') a),
  '2410 asset 0 118.00 0.00 | 2610 asset 50.00 0 0 | 4720 liability 0 0.00 18.00 | 7010 revenue -50.00 0.00 100.00',
  'Every account with a balance or a movement: September is the opening, October the movement');
select is((select r -> 'accounts' -> 0 ->> 'name' from (select current_setting('test.reports')::jsonb as r) x),
  (select name_sq from public.accounts where company_id = current_setting('test.a')::uuid and code = '2410'),
  'An account has its Albanian name');

select set_config('test.invoice', public.export_pdf_data(current_setting('test.invoice_job')::uuid)::text, true);
select is((select (r ->> 'kind', r -> 'invoice' ->> 'number', r -> 'invoice' ->> 'issue_date', r -> 'invoice' ->> 'due_date',
                   r -> 'invoice' ->> 'gross_total', r -> 'partner' ->> 'name', r -> 'partner' ->> 'address')::text
           from (select current_setting('test.invoice')::jsonb as r) x),
  '(invoice,SH-2026-0001,2026-10-05,2026-10-20,118.00,"Klienti Alfa",Mitrovicë)', 'The invoice, its dates, total and partner');
select is((select (l ->> 'description', l ->> 'quantity', l ->> 'unit_price', l ->> 'vat_rate', l ->> 'net', l ->> 'vat')::text
           from jsonb_array_elements(current_setting('test.invoice')::jsonb -> 'lines') l),
  '(Bukë,2.000,50.0000,18.00,100.00,18.00)', 'The invoice line with its VAT rate');

reset role;
update public.companies set address = 'Rr. Çamëria 5, Mitrovicë' where id = current_setting('test.a')::uuid;
set local role kontix_worker;
select is(public.export_pdf_data(current_setting('test.job')::uuid) -> 'company' ->> 'address', 'Rr. Çamëria 5, Mitrovicë',
  'The seller''s address (#392)');
select ok(has_column_privilege('authenticated', 'public.companies', 'address', 'update')
  and not has_column_privilege('anon', 'public.companies', 'address', 'update'), 'Signed-in users may set the address; RLS keeps it to the admin');

update public.jobs set status = 'done' where id = current_setting('test.job')::uuid;
select throws_ok($$select public.export_pdf_data(current_setting('test.job')::uuid)$$, 'P0001', 'KX006',
  'A done job gives nothing');
select throws_ok($$select public.export_pdf_data((select id from public.jobs where type = 'read_document' limit 1))$$,
  'P0001', 'KX006', 'A job that isn''t an export gives nothing');
select ok(not has_table_privilege('kontix_worker', 'public.account_balances', 'select')
  and not has_table_privilege('kontix_worker', 'public.invoice_lines', 'select'),
  'The worker still has no rights on the balances or the invoice lines themselves');

-- ---------------------------------------------------------------------------
-- The bucket: members read their company's PDFs
-- ---------------------------------------------------------------------------
reset role;
insert into storage.objects (bucket_id, name) values
  ('exports', current_setting('test.a') || '/' || current_setting('test.job'));
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e1250000-0000-0000-0000-00000000000c"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'exports'), 1, 'A''s owner reads A''s PDF');
select set_config('request.jwt.claims', '{"sub":"e1250000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'exports'), 0, 'B reads none of A''s PDFs');
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('exports', current_setting('test.b') || '/e1250000-0000-0000-0000-0000000000ff')$$,
  '42501', null, 'B can''t upload a PDF, even into B''s own folder: only the worker writes exports');

select * from finish();
rollback;
