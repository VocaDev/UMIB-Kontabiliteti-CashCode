-- Kontix #189: tenant isolation for posted data, RPC guards and anonymous/worker privileges.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values
  ('18920000-0000-0000-0000-00000000000a', 'a@security189.test'),
  ('18920000-0000-0000-0000-00000000000b', 'b@security189.test');
grant kontix_worker to current_user with set true;
grant usage on schema extensions to kontix_worker;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18920000-0000-0000-0000-00000000000a"}', true);
select public.create_company('Security A', null, null, false, null, 2025);
select set_config('request.jwt.claims', '{"sub":"18920000-0000-0000-0000-00000000000b"}', true);
select set_config('test.security_b', public.create_company('Security B', '810189002', null, true, '330189002', 2025)::text, true);
reset role;

insert into public.partners (id, company_id, name, nui, kind) values
  ('18920000-0000-0000-0000-000000000011', current_setting('test.security_b')::uuid, 'Customer', '812189001', 'customer'),
  ('18920000-0000-0000-0000-000000000012', current_setting('test.security_b')::uuid, 'Supplier', '812189002', 'supplier');
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date) values
  ('18920000-0000-0000-0000-000000000021', current_setting('test.security_b')::uuid, 'sales', '18920000-0000-0000-0000-000000000011', 'draft-sale', '2025-11-05'),
  ('18920000-0000-0000-0000-000000000022', current_setting('test.security_b')::uuid, 'purchase', '18920000-0000-0000-0000-000000000012', 'BILL-2', '2025-11-05');
insert into public.invoice_lines (invoice_id, company_id, line_no, description, unit_price, vat_rate_id, account_id, net)
select i.id, i.company_id, 1, 'Goods', 100.00, r.id, a.id, 0
from public.invoices i join public.accounts a on a.company_id = i.company_id and a.code = case i.kind when 'sales' then '7010' else '6200' end
join public.vat_rates r on r.code = 'standard' and r.valid_from = '2015-09-01'
where i.company_id = current_setting('test.security_b')::uuid;

set local role authenticated;
select set_config('test.security_sale', public.post_invoice('18920000-0000-0000-0000-000000000021')::text, true);
select public.post_invoice('18920000-0000-0000-0000-000000000022');
select public.record_payment('18920000-0000-0000-0000-000000000021', 50.00, '2025-11-06', 'bank', '18920000-0000-0000-0000-000000000031');
select set_config('test.security_period', id::text, true) from public.periods
where company_id = current_setting('test.security_b')::uuid and year = 2025 and month = 11;
select public.file_vat_return(current_setting('test.security_period')::uuid, 'EDI-189-B');
select public.request_backup(current_setting('test.security_b')::uuid);

-- The storage rows stand in for the files uploaded through the Storage API.
insert into storage.objects (bucket_id, name, metadata) values
  ('documents', current_setting('test.security_b') || '/18920000-0000-0000-0000-000000000041', '{"mimetype":"application/pdf","size":1000}');
select public.add_document(current_setting('test.security_b')::uuid, '18920000-0000-0000-0000-000000000041', 'Bill.pdf', repeat('b', 64));
select public.save_draft(jsonb_build_object('company_id', current_setting('test.security_b'), 'entry_date', '2025-11-07',
  'description', 'Unposted sale', 'lines', (select jsonb_agg(jsonb_build_object('account_id', id,
    case code when '2650' then 'debit' else 'credit' end, '25.00')) from public.accounts
    where company_id = current_setting('test.security_b')::uuid and code in ('2650', '7010'))));

insert into public.bank_accounts (id, company_id, account_id, bank_name)
select '18920000-0000-0000-0000-000000000051', company_id, id, 'Test bank' from public.accounts
where company_id = current_setting('test.security_b')::uuid and code = '2610';
insert into public.import_batches (company_id, kind, bank_account_id, file_name)
values (current_setting('test.security_b')::uuid, 'bank_statement', '18920000-0000-0000-0000-000000000051', 'November.csv');
select set_config('test.security_batch', id::text, true) from public.import_batches
where company_id = current_setting('test.security_b')::uuid and file_name = 'November.csv';
insert into storage.objects (bucket_id, name)
values ('imports', current_setting('test.security_b') || '/' || current_setting('test.security_batch'));
select public.queue_import(current_setting('test.security_batch')::uuid);

-- The import worker writes the parsed row and returns the batch to B to confirm.
set local role kontix_worker;
update public.import_batches set status = 'reading' where id = current_setting('test.security_batch')::uuid;
insert into public.import_rows (company_id, batch_id, row_no, fields)
values (current_setting('test.security_b')::uuid, current_setting('test.security_batch')::uuid, 2,
  '{"booking_date":"2025-11-08","amount":"10.00","line_hash":"security189"}');
update public.import_batches set status = 'ready', file_sha256 = repeat('e', 64),
  summary = '{"opening_balance":"0.00","closing_balance":"10.00","from_date":"2025-11-01","to_date":"2025-11-30"}'
where id = current_setting('test.security_batch')::uuid;
set local role authenticated;
select is(public.confirm_import(current_setting('test.security_batch')::uuid), 1, 'B imports one bank line');
select public.reconcile_bank_line((select id from public.bank_lines where company_id = current_setting('test.security_b')::uuid
  and row_no = 2), '18920000-0000-0000-0000-000000000021');

-- The same reads must find B's data as B and return zero rows as A.
create temp view security_rows with (security_invoker = true) as
with b as (select current_setting('test.security_b')::uuid as id)
select 'invoices' as relation, count(*) as visible from public.invoices t join b on t.company_id = b.id
union all select 'invoice_lines', count(*) from public.invoice_lines t join b on t.company_id = b.id
union all select 'invoice_payments', count(*) from public.invoice_payments t join b on t.company_id = b.id
union all select 'import_batches', count(*) from public.import_batches t join b on t.company_id = b.id
union all select 'import_rows', count(*) from public.import_rows t join b on t.company_id = b.id
union all select 'bank_statements', count(*) from public.bank_statements t join b on t.company_id = b.id
union all select 'vat_sales_book', count(*) from public.vat_sales_book t join b on t.company_id = b.id
union all select 'vat_purchase_book', count(*) from public.vat_purchase_book t join b on t.company_id = b.id
union all select 'vat_book_lines', count(*) from public.vat_book_lines t join b on t.company_id = b.id
union all select 'vat_book_documents', count(*) from public.vat_book_documents where entry_id = current_setting('test.security_sale')::uuid
union all select 'vat_returns', count(*) from public.vat_returns t join b on t.company_id = b.id
union all select 'documents', count(*) from public.documents t join b on t.company_id = b.id
union all select 'backup jobs', count(*) from public.jobs t join b on t.company_id = b.id where t.type = 'export_backup'
union all select 'bank_matches', count(*) from public.bank_matches t join b on t.company_id = b.id
union all select 'entry_drafts', count(*) from public.entry_drafts t join b on t.company_id = b.id
union all select 'document objects', count(*) from storage.objects
  where bucket_id = 'documents' and name = current_setting('test.security_b') || '/18920000-0000-0000-0000-000000000041'
union all select 'import objects', count(*) from storage.objects
  where bucket_id = 'imports' and name = current_setting('test.security_b') || '/' || current_setting('test.security_batch');
select is((select coalesce(string_agg(relation, ', ' order by relation), '') from security_rows where visible = 0), '', 'B sees fixture rows on every tested surface');
select set_config('request.jwt.claims', '{"sub":"18920000-0000-0000-0000-00000000000a"}', true);
select is((select coalesce(string_agg(relation, ', ' order by relation), '') from security_rows where visible <> 0), '', 'A sees zero B rows on every tested surface');
select throws_ok($$select public.post_entry(current_setting('test.security_b')::uuid, '2025-11-08', 'Other company', '[]')$$,
  'P0001', 'KX006', 'A cannot post to B');
select throws_ok($$select public.post_invoice('18920000-0000-0000-0000-000000000021')$$,
  'P0001', 'KX006', 'A cannot post B''s invoice');
select throws_ok($$select public.request_backup(current_setting('test.security_b')::uuid)$$, 'P0001', 'KX006', 'A cannot request B''s backup');
select throws_ok($$select public.vat_return_preview(current_setting('test.security_period')::uuid)$$, 'P0001', 'KX006', 'A cannot preview B''s VAT return');
select throws_ok($$select public.confirm_import(current_setting('test.security_batch')::uuid)$$, 'P0001', 'KX006', 'A cannot confirm B''s import');

set local role anon;
select set_config('request.jwt.claims', '', true);
-- No relation exceptions. Reference data requires sign-in and health_ping is a function.
select is((select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (has_table_privilege('anon', c.oid, 'select,insert,update,delete')
         or has_any_column_privilege('anon', c.oid, 'select,insert,update'))), '', 'Anon has no public table, view or column access');
select is((select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname in ('ledger_post_entry', 'post_entry', 'post_invoice',
    'record_payment', 'reverse_entry', 'correct_entry', 'post_draft', 'approve_drafts', 'reconcile_bank_line')
    and has_function_privilege('anon', p.oid, 'execute')), '', 'Anon cannot execute any posting function');

set local role kontix_worker;
select is((select coalesce(string_agg(t, ', ' order by t), '') from unnest(array['journal_entries', 'journal_lines',
  'account_balances', 'chain_heads', 'periods', 'invoices', 'vat_returns']) as tables(t)
  where has_table_privilege('kontix_worker', 'public.' || t, 'insert,update,delete,truncate')
    or has_any_column_privilege('kontix_worker', 'public.' || t, 'insert,update')), '', 'Worker cannot write protected tables or columns');
select ok(not has_function_privilege('kontix_worker', 'public.post_entry(uuid,date,text,jsonb,text,uuid,uuid,uuid)', 'execute'),
  'Worker cannot execute post_entry');
select throws_ok($$insert into public.journal_entries default values$$, '42501', 'permission denied for table journal_entries', 'Worker cannot insert a journal entry');
select throws_ok($$insert into public.journal_lines default values$$, '42501', 'permission denied for table journal_lines', 'Worker cannot insert a journal line');
reset role;

select * from finish();
rollback;
