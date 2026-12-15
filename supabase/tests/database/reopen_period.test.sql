-- Kontix #352: reopen_period and approve_period_reopen. Only the admin, with a reason, only the last sealed
-- month and never one in a closed year. If the company's accountant sealed it, he approves first. The
-- earlier seal stays in the audit log, the VAT lock stays, and the hash chain is valid all the way.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(50);

-- Fixture, as the migration owner. A is admin of Furra, C its accountant, D a second accountant, O its
-- owner (view only); B is admin of Market. Furra is VAT-registered.
insert into auth.users (id, email) values
  ('35200000-0000-0000-0000-00000000000a', 'a@reopen352.test'),
  ('35200000-0000-0000-0000-00000000000b', 'b@reopen352.test'),
  ('35200000-0000-0000-0000-00000000000c', 'c@reopen352.test'),
  ('35200000-0000-0000-0000-00000000000d', 'd@reopen352.test'),
  ('35200000-0000-0000-0000-00000000000e', 'o@reopen352.test');
create function pg_temp.login(p_who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '35200000-0000-0000-0000-00000000000' || p_who)::text, true);
$$;
select pg_temp.login('b');
select set_config('test.market', public.create_company('Market 352', null, null, false, null, 2025)::text, true);
select pg_temp.login('a');
select set_config('test.furra', public.create_company('Furra 352', '810000352', null, true, '330000352', 2025)::text, true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '35200000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '35200000-0000-0000-0000-00000000000d', 'accountant'),
  (current_setting('test.furra')::uuid, '35200000-0000-0000-0000-00000000000e', 'owner');

create function pg_temp.month_id(p_month int) returns uuid language sql as $$
  select p.id from public.periods p where p.company_id = current_setting('test.furra')::uuid and p.year = 2025 and p.month = p_month;
$$;
create function pg_temp.account(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = p_code;
$$;
create function pg_temp.sale(p_date date, p_amount text) returns uuid language sql as $$
  select public.post_entry(current_setting('test.furra')::uuid, p_date, 'Shitje me para në dorë', jsonb_build_array(
    jsonb_build_object('account_id', pg_temp.account('2650'), 'debit', p_amount),
    jsonb_build_object('account_id', pg_temp.account('7010'), 'credit', p_amount)));
$$;
create function pg_temp.vat_sale(p_date date) returns uuid language sql as $$
  select public.post_entry(current_setting('test.furra')::uuid, p_date, 'Shitje me TVSH', jsonb_build_array(
    jsonb_build_object('account_id', pg_temp.account('2650'), 'debit', '118.00'),
    jsonb_build_object('account_id', pg_temp.account('7010'), 'credit', '100.00', 'vat_role', 'base',
      'vat_code_id', (select id from public.vat_codes where code = 'out_18')),
    jsonb_build_object('account_id', pg_temp.account('4720'), 'credit', '18.00', 'vat_role', 'tax',
      'vat_code_id', (select id from public.vat_codes where code = 'out_18'))));
$$;
create function pg_temp.waiting(p_month int) returns uuid language sql as $$
  select r.id from public.period_reopen_requests r where r.period_id = pg_temp.month_id(p_month) and r.status = 'waiting';
$$;
create function pg_temp.state(p_month int) returns text language sql as $$
  select p.status from public.periods p where p.id = pg_temp.month_id(p_month);
$$;
grant execute on function pg_temp.login(text), pg_temp.month_id(int), pg_temp.account(text), pg_temp.sale(date, text),
  pg_temp.vat_sale(date), pg_temp.waiting(int), pg_temp.state(int) to authenticated;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.reopen_period(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.approve_period_reopen(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.reopen_period(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.approve_period_reopen(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.reopen_period(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.approve_period_reopen(uuid)', 'execute'),
  'Signed-in users may call the two doors; anon and service_role may not');
select ok(not has_function_privilege('authenticated', 'public.period_to_reopen(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.open_sealed_period(public.periods, text, uuid, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.open_sealed_period(public.periods, text, uuid, uuid)', 'execute'),
  'Nobody calls the two helpers directly');
select ok(not has_table_privilege('authenticated', 'public.period_reopen_requests', 'insert, update, delete, truncate')
  and not has_table_privilege('service_role', 'public.period_reopen_requests', 'select, insert, update, delete, truncate'),
  'Nobody writes a request by hand');

-- ---------------------------------------------------------------------------
-- The admin seals January (with an entry) and February. The refusals.
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.sale('2025-01-10', '100.00');
select set_config('test.jan', public.seal_period(pg_temp.month_id(1), 'Janari i kontrolluar')::text, true);
select public.seal_period(pg_temp.month_id(2), 'Shkurti i kontrolluar');

select pg_temp.login('e');
select throws_ok($$select public.reopen_period(pg_temp.month_id(2), 'Gabim')$$, 'P0001', 'KX006', 'The owner can''t reopen: KX006');
select pg_temp.login('c');
select throws_ok($$select public.reopen_period(pg_temp.month_id(2), 'Gabim')$$, 'P0001', 'KX006', 'The accountant can''t reopen: KX006');
select set_config('test.feb', pg_temp.month_id(2)::text, true);
select pg_temp.login('b');
select throws_ok($$select public.reopen_period(current_setting('test.feb')::uuid, 'Gabim')$$,
  'P0001', 'KX006', 'B can''t reopen a month of A''s company: KX006');
select throws_ok($$select public.reopen_period('00000000-0000-0000-0000-000000000000', 'Gabim')$$,
  'P0001', 'KX006', 'An unknown month: KX006, the same as another company''s');
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.reopen_period(current_setting('test.feb')::uuid, 'Gabim')$$,
  'P0001', 'KX006', 'Nobody signed in: KX006');

select pg_temp.login('a');
select throws_ok($$select public.reopen_period(pg_temp.month_id(2), null)$$, 'P0001', 'KX016', 'No reason: KX016');
select throws_ok($$select public.reopen_period(pg_temp.month_id(2), '   ')$$, 'P0001', 'KX016', 'A blank reason: KX016');
select throws_ok($$select public.reopen_period(pg_temp.month_id(2), repeat('a', 501))$$, 'P0001', 'KX007', 'A reason of 501 characters: KX007');
select throws_ok($$select public.reopen_period(pg_temp.month_id(3), 'Gabim')$$, 'P0001', 'KX022', 'March is open already: KX022');
select throws_ok($$select public.reopen_period(pg_temp.month_id(1), 'Gabim')$$,
  'P0001', 'KX008', 'January while February is sealed: KX008, only the last sealed month');

-- ---------------------------------------------------------------------------
-- The admin sealed them, so the admin reopens alone: February, then January
-- ---------------------------------------------------------------------------
select is(public.reopen_period(pg_temp.month_id(2), 'Mungon një faturë') ->> 'status', 'reopened', 'The admin reopens February alone');
select is(public.reopen_period(pg_temp.month_id(1), '  Mungon një shitje  ') ->> 'status', 'reopened', 'and then January, now the last sealed month');
select is((select p.status || '|' || num_nulls(p.sealed_by, p.sealed_at, p.seal_reason, p.checkpoint_hash, p.month_hash)
           from public.periods p where p.id = pg_temp.month_id(1)), 'open|5', 'January is open and shows no old seal');
select is((select l.user_id || '|' || (l.data ->> 'reason') || '|' || (l.data -> 'seal' ->> 'reason') || '|' || (l.data -> 'seal' ->> 'sealed_by')
           from public.audit_log l where l.entity_id = pg_temp.month_id(1) and l.action = 'reopen'),
  '35200000-0000-0000-0000-00000000000a|Mungon një shitje|Janari i kontrolluar|35200000-0000-0000-0000-00000000000a',
  'One audit row: who reopened it and why, with who had sealed it and why');
select is((select (l.data -> 'seal' ->> 'month_hash') || (l.data -> 'seal' ->> 'checkpoint_hash') || ((l.data -> 'seal' ->> 'sealed_at')::timestamptz = now())
           from public.audit_log l where l.entity_id = pg_temp.month_id(1) and l.action = 'reopen'),
  (current_setting('test.jan')::jsonb ->> 'month_hash') || (current_setting('test.jan')::jsonb ->> 'checkpoint_hash') || 'true',
  'and the earlier seal''s time, month hash and checkpoint');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain is valid after the reopen');

-- Post and seal again
select lives_ok($$select pg_temp.sale('2025-01-20', '50.00')$$, 'January takes an entry again');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain is valid after the new entry');
select set_config('test.jan2', public.seal_period(pg_temp.month_id(1), 'Janari me shitjen e re')::text, true);
select is((select p.month_hash from public.periods p where p.id = pg_temp.month_id(1)),
  encode(sha256(convert_to((select string_agg(e.hash, chr(10) order by e.seq) from public.journal_entries e
    where e.period_id = pg_temp.month_id(1)), 'UTF8')), 'hex'), 'The new month hash covers both entries');
select isnt(current_setting('test.jan2')::jsonb ->> 'month_hash', current_setting('test.jan')::jsonb ->> 'month_hash',
  'and is not the earlier one');
select is((select string_agg((l.data ->> 'reason') || '=' || (l.data ->> 'month_hash'), ', ' order by l.id) from public.audit_log l
           where l.entity_id = pg_temp.month_id(1) and l.action = 'seal'),
  'Janari i kontrolluar=' || (current_setting('test.jan')::jsonb ->> 'month_hash') || ', Janari me shitjen e re='
    || (current_setting('test.jan2')::jsonb ->> 'month_hash'), 'The audit log keeps both seals');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain is valid after the second seal');

-- ---------------------------------------------------------------------------
-- The accountant C seals February: he approves before it opens
-- ---------------------------------------------------------------------------
select pg_temp.login('c');
select public.seal_period(pg_temp.month_id(2), 'E mbylla unë');
select pg_temp.login('a');
select is(public.reopen_period(pg_temp.month_id(2), ' Një faturë e vonuar ') ->> 'status', 'requested', 'The admin''s call becomes a request');
select is(pg_temp.state(2), 'sealed', 'February stays sealed while it waits');
select is((select count(*)::int from public.audit_log l where l.entity_id = pg_temp.month_id(2) and l.action = 'reopen_request'), 1,
  'The request is in the audit log');
select throws_ok($$select public.reopen_period(pg_temp.month_id(2), 'Përsëri')$$, 'P0001', 'KX010', 'A second request while one waits: KX010');
select throws_ok($$select public.approve_period_reopen(pg_temp.waiting(2))$$, 'P0001', 'KX006', 'The admin can''t approve the request: KX006');
select throws_ok($$update public.period_reopen_requests set status = 'approved'$$, '42501', null, 'and can''t change it by hand');
select pg_temp.login('e');
select throws_ok($$select public.approve_period_reopen(pg_temp.waiting(2))$$, 'P0001', 'KX006', 'The owner can''t approve: KX006');
select pg_temp.login('d');
select throws_ok($$select public.approve_period_reopen(pg_temp.waiting(2))$$,
  'P0001', 'KX006', 'Another accountant can''t approve: only the one who sealed the month (KX006)');
select set_config('test.request', pg_temp.waiting(2)::text, true);
select pg_temp.login('b');
select is((select count(*)::int from public.period_reopen_requests), 0, 'B sees no request of A''s company');
select throws_ok($$select public.approve_period_reopen(current_setting('test.request')::uuid)$$, 'P0001', 'KX006', 'B can''t approve it: KX006');
select pg_temp.login('c');
select is(public.approve_period_reopen(current_setting('test.request')::uuid) ->> 'status', 'reopened', 'C approves and February opens');
select is((select pg_temp.state(2) || '|' || r.status || '|' || r.answered_by from public.period_reopen_requests r where r.id = current_setting('test.request')::uuid),
  'open|approved|35200000-0000-0000-0000-00000000000c', 'The request keeps who approved it');
select is((select l.user_id || '|' || (l.data ->> 'requested_by') || '|' || (l.data ->> 'reason') || '|' || (l.data -> 'seal' ->> 'sealed_by')
           from public.audit_log l where l.entity_id = pg_temp.month_id(2) and l.action = 'reopen' order by l.id desc limit 1),
  '35200000-0000-0000-0000-00000000000c|35200000-0000-0000-0000-00000000000a|Një faturë e vonuar|35200000-0000-0000-0000-00000000000c',
  'The audit row has who approved, who asked, the admin''s reason and the earlier seal');
select throws_ok($$select public.approve_period_reopen(current_setting('test.request')::uuid)$$, 'P0001', 'KX010', 'A second approval: KX010');

-- The accountant leaves while a request waits: the admin reopens alone
select public.seal_period(pg_temp.month_id(2), 'E mbylla përsëri');
select pg_temp.login('a');
select set_config('test.request', public.reopen_period(pg_temp.month_id(2), 'Edhe një faturë') ->> 'request_id', true);
reset role;
delete from public.company_members where user_id = '35200000-0000-0000-0000-00000000000c';
set local role authenticated;
select pg_temp.login('c');
select throws_ok($$select public.approve_period_reopen(current_setting('test.request')::uuid)$$,
  'P0001', 'KX006', 'An accountant who left can''t approve any more: KX006');
select pg_temp.login('a');
select is(public.reopen_period(pg_temp.month_id(2), 'Kontabilisti u largua') ->> 'status', 'reopened', 'The accountant has left, so the admin reopens alone');
select is((select string_agg(r.status, ',' order by r.status) from public.period_reopen_requests r where r.period_id = pg_temp.month_id(2)),
  'approved,dropped', 'and the request that was waiting is closed');

-- ---------------------------------------------------------------------------
-- The VAT lock stays after a reopen
-- ---------------------------------------------------------------------------
select pg_temp.vat_sale('2025-02-10');
select public.file_vat_return(pg_temp.month_id(2), 'EDI-2025-02-0001');
select public.seal_period(pg_temp.month_id(2), 'TVSH u dorëzua');
select public.reopen_period(pg_temp.month_id(2), 'Mungon amortizimi');
select throws_ok($$select pg_temp.vat_sale('2025-02-11')$$, 'P0001', 'KX013', 'The VAT of February is filed: a line with VAT is still refused (KX013)');
select lives_ok($$select pg_temp.sale('2025-02-12', '7.00')$$, 'A line without VAT goes in');
select lives_ok($$select public.seal_period(pg_temp.month_id(2), 'Me amortizimin')$$, 'February seals again, with its VAT return as it was');

-- ---------------------------------------------------------------------------
-- A closed year: its last month doesn't open. Either trace of close_year (#229) is enough.
-- ---------------------------------------------------------------------------
reset role;
select public.seal_period(pg_temp.month_id(m), 'Mbyllje') from generate_series(3, 11) m;
savepoint before_close;
select public.ledger_post_entry(current_setting('test.furra')::uuid, '2025-12-31', 'Mbyllja e vitit 2025', jsonb_build_array(
  jsonb_build_object('account_id', pg_temp.account('7010'), 'debit', '257.00'),
  jsonb_build_object('account_id', pg_temp.account('3400'), 'credit', '257.00')), 'closing', gen_random_uuid());
select public.seal_period(pg_temp.month_id(12), 'Mbyllja e vitit 2025');
set local role authenticated;
select throws_ok($$select public.reopen_period(pg_temp.month_id(12), 'Gabim')$$, 'P0001', 'KX025', 'December with the closing entry of its year: KX025');
reset role;
rollback to savepoint before_close;
select public.seal_period(pg_temp.month_id(12), 'Dhjetori');
savepoint sealed_december;
insert into public.audit_log (company_id, user_id, action, entity, data)
values (current_setting('test.furra')::uuid, '35200000-0000-0000-0000-00000000000a', 'close_year', 'fiscal_years', '{"year": 2025}');
set local role authenticated;
select throws_ok($$select public.reopen_period(pg_temp.month_id(12), 'Gabim')$$, 'P0001', 'KX025', 'A year closed without an entry (nothing to close): KX025');
reset role;
rollback to savepoint sealed_december;
set local role authenticated;
select is(public.reopen_period(pg_temp.month_id(12), 'Para mbylljes së vitit') ->> 'status', 'reopened',
  'A December sealed by hand in a year that isn''t closed opens, so the year can still be closed');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole at the end');
reset role;
select is((select string_agg(x.check_name, ', ') from (
    select 'balances' as check_name where exists (
      select 1 from public.account_balances b where b.company_id = current_setting('test.furra')::uuid
      group by b.period_id having sum(b.debit) <> sum(b.credit))
    union all select 'market' where exists (
      select 1 from public.audit_log l where l.company_id = current_setting('test.market')::uuid and l.action like 'reopen%')) x),
  null, 'Every month still balances, and nothing was logged for Market');

select * from finish();
rollback;
