-- Kontix #228: firm_workload() and the document requests.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Fixture, as the migration owner.
-- A is the accountant of Furra (VAT-registered) and the admin of Market (not VAT-registered).
-- O is the owner of Furra. B is the admin of Lumi, another firm's client.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

-- Existing clients: each was added two months ago, so its earlier months count (firm_workload starts at the
-- month a company was added, or at its first posted entry if that is earlier).
insert into public.companies (id, name, vat_registered, created_at) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania', true, now() - interval '2 months'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Market Fusha', false, now() - interval '2 months'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Lumi Trade', true, now() - interval '2 months');

insert into public.company_members (company_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'accountant'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', '11111111-1111-1111-1111-111111111111', 'admin'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'owner'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'admin');

-- Today in Kosovo, and the first days of this month and of the two before it.
create temp table t as
select d as today, date_trunc('month', d)::date as m0,
       (date_trunc('month', d) - interval '1 month')::date as m1,
       (date_trunc('month', d) - interval '2 months')::date as m2
from (select (now() at time zone 'Europe/Belgrade')::date as d) x;
grant select on t to authenticated;

-- Furra: the month before last is open and not filed, last month is open and filed, this month is open.
-- Lumi: last month is open and filed. Market: last month is sealed.
insert into public.periods (id, company_id, year, month, status, sealed_at, seal_reason)
select ('f0000000-0000-0000-0000-00000000000' || n)::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  extract(year from m)::int, extract(month from m)::int, 'open', null, null
from t, lateral (values (2, t.m2), (1, t.m1), (0, t.m0)) v(n, m);
insert into public.periods (id, company_id, year, month, status, sealed_at, seal_reason)
select 'b0000000-0000-0000-0000-000000000001'::uuid, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid, extract(year from m1)::int, extract(month from m1)::int, 'open', null::timestamptz, null::text from t
union all
select gen_random_uuid(), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', extract(year from m0)::int, extract(month from m0)::int, 'open', null, null from t
union all
select gen_random_uuid(), 'cccccccc-cccc-cccc-cccc-cccccccccccc', extract(year from m1)::int, extract(month from m1)::int, 'sealed', now(), 'Mbyllur' from t
union all
select gen_random_uuid(), 'cccccccc-cccc-cccc-cccc-cccccccccccc', extract(year from m0)::int, extract(month from m0)::int, 'open', null, null from t;

insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, boxes)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'f0000000-0000-0000-0000-000000000001', 'EDI-1', 0, 0, 0, '{}'),
       ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b0000000-0000-0000-0000-000000000001', 'EDI-2', 0, 0, 0, '{}');

-- Furra: 2 drafts waiting and 1 rejected; 2 bank lines not reconciled (imported, suggested);
-- 2 documents not posted (reading, waiting) and 1 done.
insert into public.entry_drafts (company_id, source, status, entry_date, description)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'manual', s, t.today, 'Draft' from t, unnest(array['draft', 'draft', 'rejected']) s;
insert into public.entry_drafts (company_id, source, entry_date, description)
select 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'manual', t.today, 'Lumi' from t;

insert into public.accounts (id, company_id, code, name_sq, type) values
  ('a0000000-0000-0000-0000-000000002610', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2610', 'Banka', 'asset');
insert into public.bank_accounts (id, company_id, account_id, bank_name) values
  ('ba000000-0000-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a0000000-0000-0000-0000-000000002610', 'ProCredit');
insert into public.bank_lines (company_id, bank_account_id, booking_date, amount, line_hash, status)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'ba000000-0000-0000-0000-000000000001', t.today, 10.00, 'h' || s, s
from t, unnest(array['imported', 'suggested']) s;

insert into public.documents (id, company_id, storage_path, file_name, file_sha256, mime_type, size_bytes, status)
select ('d0000000-0000-0000-0000-00000000000' || n)::uuid, c::uuid,
  'documents/' || c || '/d0000000-0000-0000-0000-00000000000' || n, 'f' || n || '.pdf', repeat(n::text, 64), 'application/pdf', 100, s
from (values (1, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'reading'), (2, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'waiting'),
             (3, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'done'), (4, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'waiting'))
  v(n, c, s);

create temp table ids (name text primary key, id uuid);
grant select, insert on ids to authenticated;

-- ---- The accountant asks Furra for last month's bank statement, and Market for an invoice ----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select lives_ok($$insert into ids select 'statement', public.request_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'bank_statement', '  Ekstrakti i bankës  ', (select m1 + 14 from t), (select today + 5 from t))$$,
  'The accountant asks Furra for last month''s bank statement');
select is((select array[kind, note, month::text, status] from public.document_requests where id = (select id from ids where name = 'statement')),
  array['bank_statement', 'Ekstrakti i bankës', (select m1::text from t), 'open'], 'It is open, for the month (its 1st day), with the trimmed note');
select lives_ok($$insert into ids select 'invoice', public.request_document('cccccccc-cccc-cccc-cccc-cccccccccccc', 'invoice')$$,
  'As admin of Market, the same user asks Market for an invoice (no note, month or due date)');
select lives_ok($$insert into ids select 'receipt', public.request_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'receipt')$$,
  'and Furra for a receipt');
select throws_ok($$select public.request_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'photo')$$, '22023', null,
  'An unknown kind is refused');
select throws_ok($$select public.request_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'other', repeat('x', 501))$$, '22023', null,
  'A note over 500 characters is refused');
select throws_ok($$select public.request_document('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'invoice')$$, 'P0001', 'KX006',
  'Not a member of Lumi: KX006');
select is((select count(*)::int from public.audit_log where action = 'request_document'), 3, 'Each request has its audit row');

-- ---- firm_workload, as the accountant ----
select is((select array_agg(company_name order by company_name) from public.firm_workload()),
  array['Furra Dardania', 'Market Fusha'], 'The accountant sees his two clients, not Lumi');
select is((select array[drafts_waiting, bank_lines_open, documents_open, requests_open, months_open_before]
           from public.firm_workload() where company_name = 'Furra Dardania'),
  array[2, 2, 2, 2, 2], 'Furra: 2 drafts, 2 bank lines, 2 documents, 2 requests, 2 earlier months open');
select is((select role from public.firm_workload() where company_name = 'Furra Dardania'), 'accountant', 'with the user''s role');
select is((select next_vat_date from public.firm_workload() where company_name = 'Furra Dardania'),
  (select (m1 + 19) from t), 'Furra''s next VAT date: the month before last is not filed, so the 20th of last month');
select is((select vat_days_left from public.firm_workload() where company_name = 'Furra Dardania'),
  (select (m1 + 19) - today from t), 'and the days left from today (negative: late)');
select ok((select vat_days_left < 0 from public.firm_workload() where company_name = 'Furra Dardania'), 'Furra is late');
select is((select array[drafts_waiting, bank_lines_open, documents_open, requests_open, months_open_before]
           from public.firm_workload() where company_name = 'Market Fusha'),
  array[0, 0, 0, 1, 0], 'Market: one request; its earlier month is sealed');
select ok((select next_vat_date is null and vat_days_left is null from public.firm_workload() where company_name = 'Market Fusha'),
  'Market is not VAT-registered: no VAT date');

-- ---- B, the admin of Lumi ----
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select is((select array[drafts_waiting::text, documents_open::text, next_vat_date::text] from public.firm_workload()),
  array['1', '1', (select (m0 + interval '1 month' + interval '19 days')::date::text from t)],
  'Lumi''s admin sees only Lumi; every ended month is filed, so this month''s return is next: the 20th of next month');
select is((select count(*)::int from public.document_requests), 0, 'B reads none of Furra''s or Market''s requests');
select throws_ok($$select public.fulfil_request((select id from ids where name = 'statement'), 'd0000000-0000-0000-0000-000000000004')$$,
  'P0001', 'KX006', 'B can''t fulfil Furra''s request');
select throws_ok($$select public.cancel_request((select id from ids where name = 'statement'))$$, 'P0001', 'KX006',
  'nor cancel it');

-- ---- O, the owner of Furra ----
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select is((select count(*)::int from public.firm_workload()), 0, 'The owner has no clients in firm_workload');
select is((select count(*)::int from public.document_requests), 2, 'The owner reads Furra''s two requests');
select throws_ok($$select public.request_document('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'invoice')$$, 'P0001', 'KX006',
  'The owner can''t create a request');
select throws_ok($$select public.fulfil_request((select id from ids where name = 'statement'), 'd0000000-0000-0000-0000-000000000004')$$,
  'P0001', 'KX006', 'nor fulfil it with another company''s document');
select lives_ok($$select public.fulfil_request((select id from ids where name = 'statement'), 'd0000000-0000-0000-0000-000000000002')$$,
  'The owner fulfils the bank statement request with an upload');
select is((select array[status, document_id::text, fulfilled_by::text] from public.document_requests where id = (select id from ids where name = 'statement')),
  array['fulfilled', 'd0000000-0000-0000-0000-000000000002', '33333333-3333-3333-3333-333333333333'], 'It is fulfilled, with the document and who');
select throws_ok($$select public.fulfil_request((select id from ids where name = 'statement'), 'd0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'KX010', 'A fulfilled request can''t be fulfilled again');
select throws_ok($$select public.remind_request((select id from ids where name = 'receipt'))$$, 'P0001', 'KX006',
  'The owner doesn''t remind or cancel');

-- ---- The accountant again ----
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select throws_ok($$select public.fulfil_request((select id from ids where name = 'receipt'), 'd0000000-0000-0000-0000-000000000001')$$,
  'P0001', 'KX006', 'The accountant asks; the owner or the admin fulfils');
select is((select requests_open from public.firm_workload() where company_name = 'Furra Dardania'), 1,
  'The fulfilled request left the open list');
select lives_ok($$select public.remind_request((select id from ids where name = 'receipt'))$$, 'The accountant reminds Furra of the receipt');
select ok((select last_reminded_at is not null from public.document_requests where id = (select id from ids where name = 'receipt')),
  'and the time of the reminder is stored');
select lives_ok($$select public.cancel_request((select id from ids where name = 'receipt'))$$, 'The accountant cancels the receipt request');
select is((select array_agg(action order by action) from public.audit_log
           where entity = 'document_requests' and action <> 'request_document'),
  array['cancel_request', 'fulfil_request', 'remind_request'], 'Fulfil, remind and cancel each have their audit row');

-- ---- A company added today with create_company: every month of the year is open, nothing is posted ----
select set_config('test.new', public.create_company('Studio e Re', null, null, true, null,
  extract(year from (select today from t))::int)::text, true);
select is((select months_open_before from public.firm_workload() where company_id = current_setting('test.new')::uuid), 0,
  'A company added today has no earlier months open, though create_company opened them');
select is((select next_vat_date from public.firm_workload() where company_id = current_setting('test.new')::uuid),
  (select (m0 + interval '1 month' + interval '19 days')::date from t),
  'and its next VAT date is this month''s: the 20th of next month, in the future');
reset role;
update public.companies set created_at = now() - interval '1 month' where id = current_setting('test.new')::uuid;
set local role authenticated;
select is((select months_open_before from public.firm_workload() where company_id = current_setting('test.new')::uuid),
  (select count(*)::int from public.periods p, t where p.company_id = current_setting('test.new')::uuid
     and make_date(p.year, p.month, 1) >= t.m1 and make_date(p.year, p.month, 1) < t.m0),
  'Added last month: last month counts (none in January, when last month is in a year create_company didn''t open)');

-- An entry before the company was added moves its start back; an opening balance doesn't.
-- The date is two months ago, or 1 January when that is in last year (create_company opened only this year).
create function pg_temp.line(p_code text, p_debit text, p_credit text) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('account_id',
    (select id from public.accounts where company_id = current_setting('test.new')::uuid and code = p_code),
    'debit', p_debit, 'credit', p_credit));
$$;
grant execute on function pg_temp.line(text, text, text) to authenticated;
create temp table e as select greatest(m2, make_date(extract(year from today)::int, 1, 1)) as d from t;
grant select on e to authenticated;
select public.post_entry(current_setting('test.new')::uuid, (select d from e), 'Gjendja fillestare',
  jsonb_build_array(pg_temp.line('2650', '500.00', null), pg_temp.line('3010', null, '500.00')), 'opening');
select is((select months_open_before from public.firm_workload() where company_id = current_setting('test.new')::uuid),
  (select count(*)::int from public.periods p, t where p.company_id = current_setting('test.new')::uuid
     and make_date(p.year, p.month, 1) >= t.m1 and make_date(p.year, p.month, 1) < t.m0),
  'An opening balance in an earlier month doesn''t move the start');
select public.post_entry(current_setting('test.new')::uuid, (select d from e), 'Zyra',
  jsonb_build_array(pg_temp.line('6600', '20.00', null), pg_temp.line('2650', null, '20.00')));
select is((select months_open_before from public.firm_workload() where company_id = current_setting('test.new')::uuid),
  (select count(*)::int from public.periods p, t, e where p.company_id = current_setting('test.new')::uuid
     and make_date(p.year, p.month, 1) >= date_trunc('month', e.d)::date and make_date(p.year, p.month, 1) < t.m0),
  'A posted entry before that month starts the count at its month');

reset role;
select * from finish();
rollback;
