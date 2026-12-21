-- Kontix #389: a failed document can be tried again or typed by hand, and the owner answers in words.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- Fixture, as the migration owner. A is admin of Furra, K its accountant, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('38900000-0000-0000-0000-00000000000a', 'a@failed-docs.test'),
  ('38900000-0000-0000-0000-00000000000b', 'b@failed-docs.test'),
  ('38900000-0000-0000-0000-00000000000c', 'k@failed-docs.test'),
  ('38900000-0000-0000-0000-00000000000d', 'o@failed-docs.test');
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '38900000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '38900000-0000-0000-0000-00000000000d', 'owner');
create function pg_temp.doc(n int) returns uuid language sql as $$ select ('d3890000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.draft(n int) returns uuid language sql as $$ select ('e3890000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into storage.objects (bucket_id, name, metadata)
select 'documents', current_setting('test.furra') || '/' || pg_temp.doc(n), '{"mimetype": "application/pdf", "size": 1000}' from generate_series(1, 5) n;
insert into storage.objects (bucket_id, name, metadata)
values ('documents', current_setting('test.market') || '/' || pg_temp.doc(9), '{"mimetype": "application/pdf", "size": 1000}');

-- The worker's failure: the job failed with its code, the document rejected.
create function pg_temp.fail(p_doc uuid) returns void language sql as $$
  update public.jobs set status = 'failed', attempts = 3, error_code = 'pdf_unreadable' where target_id = p_doc;
  update public.documents set status = 'rejected' where id = p_doc;
$$;
create function pg_temp.state(p_doc uuid) returns text language sql security definer as $$
  select d.status || ' ' || string_agg(j.status || ' ' || j.attempts || ' ' || coalesce(j.error_code, '-'), ',')
  from public.documents d join public.jobs j on j.target_id = d.id where d.id = p_doc group by d.status;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000d"}', true);
select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(1), 'fatura.pdf', repeat('1', 64));
select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(2), 'kupon.pdf', repeat('2', 64));
select throws_ok($$select public.retry_document(pg_temp.doc(1))$$, 'P0001', 'KX010', 'A document being read isn''t tried again');
reset role;
select pg_temp.fail(pg_temp.doc(1));
select pg_temp.fail(pg_temp.doc(2));

-- ---- "Provo përsëri" ----
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.retry_document(pg_temp.doc(1))$$, 'P0001', 'KX006', 'Another company''s admin can''t try it again');
select throws_ok($$select public.retry_document(gen_random_uuid())$$, 'P0001', 'KX006', 'and an unknown document looks the same');
select lives_ok($$select public.add_document(current_setting('test.market')::uuid, pg_temp.doc(9), 'fatura.pdf', repeat('1', 64))$$,
  'The same file in another company is a new document there');
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000d"}', true);
select lives_ok($$select public.retry_document(pg_temp.doc(1))$$, 'The owner tries his failed document again');
select is(pg_temp.state(pg_temp.doc(1)), 'reading queued 0 -', 'It waits in the queue again, as a new one');
select throws_ok($$select public.retry_document(pg_temp.doc(1))$$, 'P0001', 'KX010', 'A second click retries nothing');

-- ---- The same file again: a failed document isn't a duplicate ----
select throws_ok($$select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(3), 'fatura.pdf', repeat('1', 64))$$,
  '23505', null, 'The same file as one being read is still refused');
select is(public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(3), 'kupon-2.pdf', repeat('2', 64)), pg_temp.doc(2),
  'The same file as a failed document gives back that document');
select is(pg_temp.state(pg_temp.doc(2)), 'reading queued 0 -', 'which is read again');
select is((select count(*)::int from public.documents where company_id = current_setting('test.furra')::uuid), 2, 'and no second document is made');
reset role;
select is((select count(*)::int from public.audit_log where company_id = current_setting('test.furra')::uuid and action = 'retry_document'), 2,
  'Both retries are in the company''s log');

-- ---- "Shkruaje vetë": an entry and an unpaid bill with the document ----
select pg_temp.fail(pg_temp.doc(1));
select pg_temp.fail(pg_temp.doc(2));
create function pg_temp.expense(p_doc uuid) returns jsonb language sql as $$
  select jsonb_build_object('company_id', c.id, 'entry_date', '2026-11-05', 'description', 'Kupon', 'document_id', p_doc,
    'lines', jsonb_build_array(jsonb_build_object('account_id', a.id, 'debit', '20.00', 'credit', '0'),
                               jsonb_build_object('account_id', b.id, 'debit', '0', 'credit', '20.00')))
  from (select current_setting('test.furra')::uuid as id) c
  join public.accounts a on a.company_id = c.id and a.code = '6600'
  join public.accounts b on b.company_id = c.id and b.code = '2650';
$$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000c"}', true);
select set_config('test.entry', public.record_draft(pg_temp.draft(1), pg_temp.expense(pg_temp.doc(1)))::text, true);
select is((select document_id from public.journal_entries where id = current_setting('test.entry')::uuid), pg_temp.doc(1),
  'The entry typed by hand carries the document');
select is(split_part(pg_temp.state(pg_temp.doc(1)), ' ', 1), 'done', 'and the document is recorded');
select throws_ok($$select public.retry_document(pg_temp.doc(1))$$, 'P0001', 'KX010', 'so it isn''t read again');
select throws_ok($$select public.record_draft(pg_temp.draft(9), pg_temp.expense(pg_temp.doc(1)))$$, 'P0001', 'KX010', 'nor typed a second time');
insert into public.partners (id, company_id, name, kind) values ('c3890000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Mulliri', 'supplier');
insert into public.invoices (company_id, kind, partner_id, number, issue_date, document_id)
values (current_setting('test.furra')::uuid, 'purchase', 'c3890000-0000-0000-0000-000000000001', 'M-1', '2026-11-06', pg_temp.doc(2));
select set_config('test.bill', (select id from public.invoices where number = 'M-1')::text, true);
insert into public.invoice_lines (company_id, invoice_id, line_no, description, quantity, unit_price, account_id, net, vat)
select current_setting('test.furra')::uuid, current_setting('test.bill')::uuid, 1, 'Miell', 1, 30, a.id, 30, 0
from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '6600';
select lives_ok($$select public.post_invoice(current_setting('test.bill')::uuid)$$, 'A bill not paid yet is posted with its document');
select is(split_part(pg_temp.state(pg_temp.doc(2)), ' ', 1), 'done', 'and that document is recorded too');

-- ---- A document rejected with "Jo" didn't fail ----
select public.add_document(current_setting('test.furra')::uuid, pg_temp.doc(4), 'tjeter.pdf', repeat('4', 64));
reset role;
update public.jobs set status = 'done' where target_id = pg_temp.doc(4);
update public.documents set status = 'waiting' where id = pg_temp.doc(4);
insert into public.entry_drafts (id, company_id, source, entry_date, description, document_id, grp, question) values
  (pg_temp.draft(2), current_setting('test.furra')::uuid, 'ai', '2026-11-10', 'Fatura Mulliri', pg_temp.doc(4), 'decide', null),
  (pg_temp.draft(3), current_setting('test.furra')::uuid, 'ai', '2026-11-11', 'Pagesë 80,00', null, 'ask_owner', 'Çka është kjo pagesë?'),
  (pg_temp.draft(4), current_setting('test.furra')::uuid, 'ai', '2026-11-12', 'Kupon pa emër', null, 'ask_owner', null);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000c"}', true);

-- ---- The accountant asks about a draft ----
select set_config('test.ask', public.ask_about_draft(pg_temp.draft(2), '  Për çka ishte kjo faturë?  ')::text, true);
select is((select kind || ' ' || status || ' ' || note || ' ' || (draft_id = pg_temp.draft(2)) from public.document_requests where id = current_setting('test.ask')::uuid),
  'other open Për çka ishte kjo faturë? true', 'The question names its draft and is trimmed');
select throws_ok($$select public.ask_about_draft(pg_temp.draft(2), 'Edhe një herë?')$$, 'P0001', 'KX010', 'One question waits at a time');
select throws_ok($$select public.ask_about_draft(pg_temp.draft(3), '   ')$$, 'P0001', 'KX007', 'An empty question is refused');
select throws_ok($$select public.ask_about_draft(pg_temp.draft(3), repeat('x', 501))$$, 'P0001', 'KX007', 'and one above 500 characters');
select throws_ok($$select public.ask_about_draft(pg_temp.draft(1), 'E postuar?')$$, 'P0001', 'KX010', 'A posted draft has no questions');
select throws_ok($$select public.answer_request(current_setting('test.ask')::uuid, 'Unë')$$, 'P0001', 'KX006', 'The accountant doesn''t answer for the owner');
select throws_ok($$select public.answer_draft(pg_temp.draft(3), 'Unë')$$, 'P0001', 'KX006', 'nor the AI''s question');

-- ---- The owner answers in words ----
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.ask_about_draft(pg_temp.draft(3), 'Pse?')$$, 'P0001', 'KX006', 'The owner doesn''t ask');
select throws_ok($$select public.answer_request(current_setting('test.ask')::uuid, ' ')$$, 'P0001', 'KX007', 'An empty answer is refused');
select throws_ok($$select public.answer_draft(pg_temp.draft(2), repeat('x', 501))$$, 'P0001', 'KX007', 'and one above 500 characters');
select lives_ok($$select public.answer_draft(pg_temp.draft(2), ' Miell për furrën ')$$, 'The owner answers the accountant''s question on the draft');
select is((select status || ' ' || answer || ' ' || (fulfilled_by = '38900000-0000-0000-0000-00000000000d') || ' ' || (document_id is null)
           from public.document_requests where id = current_setting('test.ask')::uuid),
  'fulfilled Miell për furrën true true', 'The answer is kept with who gave it, without a document');
select throws_ok($$select public.answer_request(current_setting('test.ask')::uuid, 'Tjetër')$$, 'P0001', 'KX010', 'It is answered once');
select lives_ok($$select public.answer_draft(pg_temp.draft(3), 'Qiraja e depos')$$, 'The AI''s own question is answered too');
select is((select note || ' ' || answer || ' ' || (asked_by is null) from public.document_requests where draft_id = pg_temp.draft(3)),
  'Çka është kjo pagesë? Qiraja e depos true', 'with the AI''s question beside it');
select throws_ok($$select public.answer_draft(pg_temp.draft(3), 'Prapë')$$, 'P0001', 'KX010', 'and once');
select lives_ok($$select public.answer_draft(pg_temp.draft(4), 'Naftë')$$, 'A question without a text of the AI is answered as well');
select is((select note from public.document_requests where draft_id = pg_temp.draft(4)), 'Kupon pa emër', 'and keeps the draft''s description');
select throws_ok($$select public.answer_draft(pg_temp.draft(2), 'Prapë')$$, 'P0001', 'KX010', 'A draft nobody asks about has nothing to answer');
select is((select count(*)::int from public.entry_drafts where id in (pg_temp.draft(2), pg_temp.draft(3), pg_temp.draft(4)) and status = 'draft'), 3,
  'The answers post nothing');

-- ---- The accountant asks again; "Jo" closes what still waits ----
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000c"}', true);
select set_config('test.again', public.ask_about_draft(pg_temp.draft(2), 'Sa thasë?')::text, true);
select public.reject_draft(pg_temp.draft(2));
select is((select status from public.document_requests where id = current_setting('test.again')::uuid), 'cancelled',
  'The question of a rejected draft leaves the owner''s list');
select is((select status from public.document_requests where id = current_setting('test.ask')::uuid), 'fulfilled', 'and an answered one stays');
select throws_ok($$select public.retry_document(pg_temp.doc(4))$$, 'P0001', 'KX010', 'A document rejected with "Jo" isn''t read again');

-- ---- Another company ----
select set_config('request.jwt.claims', '{"sub":"38900000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.ask_about_draft(pg_temp.draft(3), 'Unë?')$$, 'P0001', 'KX006', 'B can''t ask about Furra''s draft');
select throws_ok($$select public.answer_draft(pg_temp.draft(3), 'Unë?')$$, 'P0001', 'KX006', 'nor answer it');
select is((select count(*)::int from public.document_requests), 0, 'nor see the questions');

-- ---- A request for a document is still fulfilled with one, and never without anything ----
reset role;
select throws_ok($$insert into public.document_requests (company_id, kind, status, fulfilled_at) values (current_setting('test.furra')::uuid, 'other', 'fulfilled', now())$$,
  '23514', null, 'A fulfilled request has a document or an answer');
select throws_ok($$update public.document_requests set answer = '  ' where draft_id = pg_temp.draft(3)$$, '23514', null, 'and the answer is never blank');

select * from finish();
rollback;
