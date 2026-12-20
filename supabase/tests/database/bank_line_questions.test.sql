-- Kontix #355: ask_about_line and answer_line. The accountant asks, the owner answers, nothing is posted;
-- the wrong role, another company, a matched line and a second question are refused; a waiting line still
-- counts as open everywhere and can still be matched.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- Fixture, as the migration owner. A is admin of Furra, C its accountant, O its owner; B is admin of Market.
insert into auth.users (id, email) values
  ('35500000-0000-0000-0000-00000000000a', 'a@ask355.test'),
  ('35500000-0000-0000-0000-00000000000b', 'b@ask355.test'),
  ('35500000-0000-0000-0000-00000000000c', 'c@ask355.test'),
  ('35500000-0000-0000-0000-00000000000e', 'o@ask355.test');
create function pg_temp.login(p_who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '35500000-0000-0000-0000-00000000000' || p_who)::text, true);
$$;
select pg_temp.login('b');
select set_config('test.market', public.create_company('Market 355', null, null, false, null, 2026)::text, true);
select pg_temp.login('a');
select set_config('test.furra', public.create_company('Furra 355', null, null, false, null, 2026)::text, true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '35500000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '35500000-0000-0000-0000-00000000000e', 'owner');

create function pg_temp.account(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = p_code;
$$;
create function pg_temp.line(p_n int) returns uuid language sql as $$ select ('35510000-0000-0000-0000-00000000000' || p_n)::uuid $$;
create function pg_temp.status(p_n int) returns text language sql as $$
  select b.status from public.bank_lines b where b.id = pg_temp.line(p_n);
$$;
-- What the books hold: the entries, every balance, and the bank's equation, today's and the month's.
create function pg_temp.books() returns text language sql as $$
  select (select count(*) from public.journal_entries where company_id = current_setting('test.furra')::uuid) || '|'
    || (select coalesce(string_agg(account_id || ':' || debit || ':' || credit, ',' order by account_id, period_id), '')
        from public.account_balances where company_id = current_setting('test.furra')::uuid) || '|'
    || (select books_balance || '/' || unreconciled || '/' || unreconciled_lines || '/' || coalesce(difference::text, '-')
        from public.bank_reconciliation where company_id = current_setting('test.furra')::uuid) || '|'
    || (select public.period_checklist(p.id) ->> 'bank_issues' from public.periods p
        where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month = 10);
$$;
grant execute on function pg_temp.login(text), pg_temp.account(text), pg_temp.line(int), pg_temp.status(int), pg_temp.books() to authenticated;

insert into public.bank_accounts (id, company_id, account_id, bank_name)
values ('35520000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, pg_temp.account('2610'), 'ProCredit');
-- A statement for October: opening 0.00, the deposit and two more lines, closing 37.50
insert into public.import_batches (id, company_id, kind, bank_account_id, file_name, status)
values ('35530000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'bank_statement',
  '35520000-0000-0000-0000-000000000001', 'tetor.csv', 'confirmed');
insert into public.bank_statements (id, company_id, bank_account_id, batch_id, opening_balance, closing_balance, from_date, to_date, file_sha256)
values ('35540000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, '35520000-0000-0000-0000-000000000001',
  '35530000-0000-0000-0000-000000000001', 0.00, 37.50, '2026-10-01', '2026-10-31', repeat('a', 64));
insert into public.bank_lines (id, company_id, bank_account_id, statement_id, row_no, booking_date, amount, reference, line_hash)
select pg_temp.line(n), current_setting('test.furra')::uuid, '35520000-0000-0000-0000-000000000001',
  '35540000-0000-0000-0000-000000000001', n, d::date, a, r, 'q' || n
from (values (1, '2026-10-24', 40.00, 'Depozitë'), (2, '2026-10-25', -2.00, 'Pagesë pa emër'), (3, '2026-10-26', -0.50, 'Komision')) x (n, d, a, r);
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-24', 'Depozitë e xhiros', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.account('2610'), 'debit', '40.00'),
  jsonb_build_object('account_id', pg_temp.account('7010'), 'credit', '40.00')));
create temp table before as select pg_temp.books() as books;
grant select on before to authenticated;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok((select bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
    and not has_function_privilege('service_role', f, 'execute') and not has_function_privilege('kontix_worker', f, 'execute'))
  from unnest(array['public.ask_about_line(uuid, text)', 'public.answer_line(uuid, text)']) f),
  'Signed-in users may call the two functions; anon, service_role and the worker may not');
select ok(has_table_privilege('authenticated', 'public.bank_line_questions', 'select')
  and not (select bool_or(has_table_privilege(r, 'public.bank_line_questions', 'insert, update, delete, truncate'))
           from unnest(array['authenticated', 'anon', 'service_role', 'kontix_worker']) r),
  'Users read the questions; nobody writes them directly');

-- ---------------------------------------------------------------------------
-- Who may ask
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.login('e');
select throws_ok($$select public.ask_about_line(pg_temp.line(2), 'Për çfarë ishte?')$$, 'P0001', 'KX006', 'The owner can''t ask');
select pg_temp.login('b');
select throws_ok($$select public.ask_about_line(pg_temp.line(2), 'Për çfarë ishte?')$$, 'P0001', 'KX006', 'Another company can''t ask');
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.ask_about_line(pg_temp.line(2), 'Për çfarë ishte?')$$, 'P0001', 'KX006', 'Nobody signed in can''t ask');
select pg_temp.login('c');
select throws_ok($$select public.ask_about_line(gen_random_uuid(), 'Për çfarë ishte?')$$, 'P0001', 'KX006', 'An unknown line looks like another company''s');
select throws_ok($$select public.ask_about_line(pg_temp.line(2), '  ')$$, 'P0001', 'KX007', 'An empty question is refused');
select throws_ok($$select public.ask_about_line(pg_temp.line(2), null)$$, 'P0001', 'KX007', 'and a null one');
select throws_ok($$select public.ask_about_line(pg_temp.line(2), repeat('a', 501))$$, 'P0001', 'KX007', 'and one above 500 characters');

select lives_ok($$select public.ask_about_line(pg_temp.line(2), ' Për çfarë ishte? ')$$, 'The accountant asks');
select is(pg_temp.status(2), 'waiting_owner', 'The line waits for the owner');
select is((select question || '|' || asked_by || '|' || (asked_at is not null) || '|' || (answer is null) from public.bank_line_questions),
  'Për çfarë ishte?|35500000-0000-0000-0000-00000000000c|true|true', 'The question is kept with who and when');
select throws_ok($$select public.ask_about_line(pg_temp.line(2), 'Dhe kjo?')$$, 'P0001', 'KX010', 'A second question while one waits is refused');
select throws_ok($$update public.bank_line_questions set question = 'x'$$, '42501', null, 'and a question can''t be changed by hand');

-- ---------------------------------------------------------------------------
-- A line that waits is still open
-- ---------------------------------------------------------------------------
select is(pg_temp.books(), (select books from before), 'Asking changes no balance, and the line still counts as unreconciled, in the month''s checklist too');
select is((select bank_lines_open from public.firm_workload() where company_id = current_setting('test.furra')::uuid), 3,
  'The client''s workload still counts it');

-- ---------------------------------------------------------------------------
-- Who may answer
-- ---------------------------------------------------------------------------
select throws_ok($$select public.answer_line(pg_temp.line(2), 'Qiraja')$$, 'P0001', 'KX006', 'The accountant can''t answer');
select pg_temp.login('b');
select throws_ok($$select public.answer_line(pg_temp.line(2), 'Qiraja')$$, 'P0001', 'KX006', 'Another company can''t answer');
select is((select count(*)::int from public.bank_line_questions), 0, 'and reads no question of Furra');
select pg_temp.login('e');
select throws_ok($$select public.answer_line(pg_temp.line(2), ' ')$$, 'P0001', 'KX007', 'An empty answer is refused');
select throws_ok($$select public.answer_line(pg_temp.line(2), repeat('a', 501))$$, 'P0001', 'KX007', 'and one above 500 characters');
select throws_ok($$select public.answer_line(pg_temp.line(3), 'Qiraja')$$, 'P0001', 'KX010', 'A line nobody asked about can''t be answered');
select lives_ok($$select public.answer_line(pg_temp.line(2), 'Qiraja e zyrës')$$, 'The owner answers');
select is(pg_temp.status(2), 'imported', 'The line is back among the open ones');
select is((select answer || '|' || answered_by || '|' || (answered_at is not null) from public.bank_line_questions),
  'Qiraja e zyrës|35500000-0000-0000-0000-00000000000e|true', 'The answer is kept with who and when');
select is(pg_temp.books(), (select books from before), 'The answer posts nothing and changes no balance');
select throws_ok($$select public.answer_line(pg_temp.line(2), 'Tjetër')$$, 'P0001', 'KX010', 'A question is answered once');

-- ---------------------------------------------------------------------------
-- Ask again, the admin, and a match while a question waits
-- ---------------------------------------------------------------------------
select pg_temp.login('a');
select lives_ok($$select public.ask_about_line(pg_temp.line(2), 'Për cilin muaj?')$$, 'After the answer the line can be asked about again');
select lives_ok($$select public.answer_line(pg_temp.line(2), 'Tetor')$$, 'The admin may answer');
select is((select string_agg(answer, ',' order by answer) from public.bank_line_questions), 'Qiraja e zyrës,Tetor', 'Both answers are kept');

select pg_temp.login('c');
select public.ask_about_line(pg_temp.line(1), 'A është xhiroja?');
select is((select count(*)::int from public.suggest_bank_matches('35520000-0000-0000-0000-000000000001') where bank_line_id = pg_temp.line(1)), 1,
  'A line that waits still gets its suggestion');
select lives_ok($$select public.reconcile_bank_line(pg_temp.line(1), null,
  (select entry_id from public.suggest_bank_matches('35520000-0000-0000-0000-000000000001') where bank_line_id = pg_temp.line(1)))$$,
  'and the accountant may match it');
select throws_ok($$select public.ask_about_line(pg_temp.line(1), 'Dhe kjo?')$$, 'P0001', 'KX010', 'A matched line can''t be asked about');
select pg_temp.login('e');
select throws_ok($$select public.answer_line(pg_temp.line(1), 'Po')$$, 'P0001', 'KX010', 'nor answered');
select is(pg_temp.status(1), 'reconciled', 'and stays matched');

reset role;
select is((select string_agg(action || '/' || right(user_id::text, 1), ',' order by id) from public.audit_log
           where company_id = current_setting('test.furra')::uuid and action in ('ask_about_line', 'answer_line')
             and entity = 'bank_lines' and data ? 'question_id'),
  'ask_about_line/c,answer_line/e,ask_about_line/a,answer_line/a,ask_about_line/c', 'Each question and each answer leaves an audit row');

select * from finish();
rollback;
