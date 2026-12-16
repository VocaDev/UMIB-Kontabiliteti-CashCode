-- Kontix #231, second part: limits per user per hour on invitations, document requests and sent reports
-- (KX023), and a reversal can't be reversed (KX029).
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- ---------------------------------------------------------------------------
-- Fixture. A is admin of Furra and accountant of Market, B is admin of Market.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('23120000-0000-0000-0000-00000000000a', 'a@more231.test'),
  ('23120000-0000-0000-0000-00000000000b', 'b@more231.test');
create function pg_temp.as_user(p text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '23120000-0000-0000-0000-00000000000' || p)::text, true);
end;
$$;
create function pg_temp.as_system() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

select set_config('request.jwt.claims', '{"sub":"23120000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market More', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"23120000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra More', null, null, false, null, 2026)::text, true);
select pg_temp.as_system();
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.market')::uuid, '23120000-0000-0000-0000-00000000000a', 'accountant');

select is(array[public.rate_limit('invite'), public.rate_limit('request_document'), public.rate_limit('send_report')],
  array[30, 60, 30], 'The limits per user per hour: 30 invitations, 60 document requests, 30 sent reports');
select is(array[public.rate_limit('upload'), public.rate_limit('export_pdf'), public.rate_limit('export_backup'), public.rate_limit('import')],
  array[100, 60, 5, 20], 'The first four limits did not change');

-- ---------------------------------------------------------------------------
-- Invitations: 30 an hour. The same email again replaces the open one, but it still counts.
-- ---------------------------------------------------------------------------
select pg_temp.as_user('a');
select is((select count(public.invite_user(current_setting('test.furra')::uuid, 'pat@more231.test', 'owner'))::int
           from generate_series(1, 30)), 30, 'A sends 30 invitations in an hour');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'tjeter@more231.test', 'owner')$$,
  'P0001', 'KX023', 'The 31st invitation in the hour is refused with KX023');
select throws_ok($$select public.invite_user(current_setting('test.market')::uuid, 'tjeter@more231.test', 'owner')$$,
  'P0001', 'KX023', 'The limit is per user, not per company: A can''t invite in Market either');
select pg_temp.as_user('b');
select lives_ok($$select public.invite_user(current_setting('test.market')::uuid, 'tjeter@more231.test', 'owner')$$,
  'B is not affected by A''s limit');
select pg_temp.as_system();
select is((select count(*)::int from public.invitations where company_id = current_setting('test.furra')::uuid), 30,
  'The refused invitation left no row');
select is((select count(*)::int from public.audit_log where company_id = current_setting('test.furra')::uuid and action = 'invite'), 30,
  'and no audit row');
select is((select count(*)::int from public.invitations where company_id = current_setting('test.furra')::uuid and revoked_at is null), 1,
  'and the open invitation it came after is still open');
update public.invitations set created_at = now() - interval '61 minutes'
where id = (select id from public.invitations where company_id = current_setting('test.furra')::uuid and revoked_at is not null limit 1);
select pg_temp.as_user('a');
select lives_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'tjeter@more231.test', 'owner')$$,
  'Once one invitation is older than an hour, A may invite again');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'treti@more231.test', 'owner')$$,
  'P0001', 'KX023', 'and the next one is refused again');

-- ---------------------------------------------------------------------------
-- Document requests: 60 an hour, over all the clients together. A cancelled one still counts.
-- ---------------------------------------------------------------------------
select is((select count(public.request_document(
             case when i % 2 = 0 then current_setting('test.furra') else current_setting('test.market') end::uuid, 'invoice'))::int
           from generate_series(1, 60) i), 60, 'A asks two clients for 60 documents in an hour');
select throws_ok($$select public.request_document(current_setting('test.market')::uuid, 'invoice')$$,
  'P0001', 'KX023', 'The 61st request in the hour is refused');
select lives_ok($$select public.cancel_request((select id from public.document_requests where company_id = current_setting('test.furra')::uuid limit 1))$$,
  'A still cancels a request over the limit');
select throws_ok($$select public.request_document(current_setting('test.market')::uuid, 'invoice')$$,
  'P0001', 'KX023', 'and the cancelled one still counts');
select pg_temp.as_user('b');
select lives_ok($$select public.request_document(current_setting('test.market')::uuid, 'invoice')$$, 'B can still ask');
select pg_temp.as_system();
select is((select count(*)::int from public.document_requests), 61, 'The refused requests left no row');

-- ---------------------------------------------------------------------------
-- Sent reports: 30 an hour, in sealed months of older years.
-- ---------------------------------------------------------------------------
insert into public.periods (company_id, year, month, status, sealed_at, seal_reason)
select current_setting('test.furra')::uuid, y, m, 'sealed', now(), 'Muaji u kontrollua'
from generate_series(2023, 2025) y, generate_series(1, 12) m
on conflict do nothing;
insert into public.periods (company_id, year, month, status, sealed_at, seal_reason)
values (current_setting('test.market')::uuid, 2025, 12, 'sealed', now(), 'Muaji u kontrollua') on conflict do nothing;
create function pg_temp.month(p_company text, y int, m int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting(p_company)::uuid and year = y and month = m;
$$;
select pg_temp.as_user('a');
select is((select count(public.send_month_report(pg_temp.month('test.furra', 2023 + (i - 1) / 12, 1 + (i - 1) % 12)))::int
           from generate_series(1, 30) i), 30, 'A sends 30 reports in an hour');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 2025, 12))$$,
  'P0001', 'KX023', 'The 31st report in the hour is refused');
select throws_ok($$select public.send_month_report(pg_temp.month('test.market', 2025, 12))$$,
  'P0001', 'KX023', 'also for another client');
select throws_ok($$select public.send_month_report(pg_temp.month('test.furra', 2026, 1))$$,
  'P0001', 'KX022', 'An open month still says it isn''t closed, not that the limit is reached');
select pg_temp.as_user('b');
select lives_ok($$select public.send_month_report(pg_temp.month('test.market', 2025, 12))$$, 'B can still send its report');
select pg_temp.as_system();
select is((select count(*)::int from public.jobs where company_id = current_setting('test.furra')::uuid and type = 'export_pdf'), 30,
  'The refused report left no PDF job');

-- A seed or a migration has no signed-in user and is not limited.
select lives_ok($$insert into public.document_requests (company_id, asked_by, kind)
  select current_setting('test.furra')::uuid, '23120000-0000-0000-0000-00000000000a', 'other' from generate_series(1, 70)$$,
  'Rows written with no signed-in user are not limited');

-- ---------------------------------------------------------------------------
-- A reversal can't be reversed
-- ---------------------------------------------------------------------------
create function pg_temp.lines(p_debit text, p_credit text) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_debit), 'debit', '20.00', 'credit', '0'),
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = p_credit), 'debit', '0', 'credit', '20.00'));
$$;
select pg_temp.as_user('a');
select set_config('test.entry', public.post_entry(current_setting('test.furra')::uuid, '2026-12-10', 'Zhvlerësim', pg_temp.lines('6300', '1290'))::text, true);
select set_config('test.storno', public.reverse_entry(current_setting('test.entry')::uuid, '2026-12-11', 'gabim')::text, true);
select throws_ok($$select public.reverse_entry(current_setting('test.storno')::uuid, '2026-12-12', 'gabim')$$,
  'P0001', 'KX029', 'A reversal can''t be reversed: KX029');
select throws_ok($$select public.correct_entry(current_setting('test.storno')::uuid, pg_temp.lines('6300', '1290'), 'gabim')$$,
  'P0001', 'KX029', 'and correct_entry refuses it too');
select throws_ok($$select public.reverse_entry(current_setting('test.entry')::uuid, '2026-12-12', 'gabim')$$,
  'P0001', 'KX010', 'The original still says it was already reversed');
select pg_temp.as_system();
select is((select sum(l.debit - l.credit) from public.journal_lines l join public.accounts a on a.id = l.account_id
           where a.company_id = current_setting('test.furra')::uuid and a.code = '1290'), 0.00, 'The account stays at zero');
select ok((select r.rolname from pg_proc p join pg_roles r on r.oid = p.proowner where p.proname = 'reverse_entry') = 'ledger_owner'
          and has_function_privilege('authenticated', 'public.reverse_entry(uuid, date, text)', 'execute')
          and not has_function_privilege('anon', 'public.reverse_entry(uuid, date, text)', 'execute')
          and not has_function_privilege('authenticated', 'public.rows_rate_limit()', 'execute'),
  'reverse_entry keeps its owner and rights, and nobody calls the trigger');

select * from finish();
rollback;
