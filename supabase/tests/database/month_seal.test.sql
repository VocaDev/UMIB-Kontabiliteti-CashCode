-- Kontix #178: period_checklist and seal_period. Months seal in order, with a reason, only by an admin
-- or accountant of the month's company, and only when nothing blocks them; a sealed month stores its
-- checkpoint hash and month hash, and nothing can be posted into it any more.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Fixture, as the migration owner. A is admin of Furra, C its accountant, O its owner (view only),
-- B admin of Market.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix'),
  ('44444444-4444-4444-4444-444444444444', 'c@test.kontix');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner'),
  (current_setting('test.furra')::uuid, '44444444-4444-4444-4444-444444444444', 'accountant');

-- Furra's month and account ids, and a balanced sale of an amount on a date.
create function pg_temp.month_id(p_month int) returns uuid language sql as $$
  select p.id from public.periods p where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month = p_month;
$$;
create function pg_temp.sale(p_date date, p_amount text) returns uuid language sql as $$
  select public.post_entry(current_setting('test.furra')::uuid, p_date, 'Shitje me para në dorë', jsonb_build_array(
    jsonb_build_object('account_id', (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '2650'), 'debit', p_amount),
    jsonb_build_object('account_id', (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '7010'), 'credit', p_amount)));
$$;
grant execute on function pg_temp.month_id(int), pg_temp.sale(date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.seal_period(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.period_checklist(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.seal_period(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.seal_period(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.period_checklist(uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.period_checklist(uuid)', 'execute'),
  'Signed-in users may call seal_period and period_checklist; anon and service_role may not');
select ok(not has_function_privilege('authenticated', 'public.reject_entry_in_sealed_period()', 'execute')
  and not has_function_privilege('service_role', 'public.reject_entry_in_sealed_period()', 'execute'),
  'Nobody calls the sealed-month trigger function');
select ok(not has_table_privilege('authenticated', 'public.periods', 'update'),
  'Users can''t change a month by hand: only seal_period seals it');

-- ---------------------------------------------------------------------------
-- An empty January seals; its month hash is the hash of nothing
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is((public.period_checklist(pg_temp.month_id(1)) ->> 'ready')::boolean, true, 'An empty first month is ready');
select is(public.seal_period(pg_temp.month_id(1), '  Muaji pa lëvizje  ') ->> 'month_hash',
  encode(sha256(''::bytea), 'hex'), 'A seals January; an empty month hashes the empty text');
select is((select p.status || '|' || p.seal_reason || '|' || p.sealed_by || '|' || p.checkpoint_hash
           from public.periods p where p.id = pg_temp.month_id(1)),
  'sealed|Muaji pa lëvizje|11111111-1111-1111-1111-111111111111|' || repeat('0', 64),
  'The month keeps who sealed it, the trimmed reason and the chain head (still the start)');
select throws_ok($$select public.seal_period(pg_temp.month_id(1), 'Përsëri')$$,
  'P0001', 'KX004', 'A second seal of the same month: KX004');

-- ---------------------------------------------------------------------------
-- February has two sales. The refusals first.
-- ---------------------------------------------------------------------------
select set_config('test.e1', pg_temp.sale('2026-02-10', '100.00')::text, true);
select set_config('test.e2', pg_temp.sale('2026-02-20', '50.50')::text, true);
select set_config('test.e3', pg_temp.sale('2026-03-05', '20.00')::text, true);

select throws_ok($$select public.seal_period(pg_temp.month_id(3), 'Mbyllje')$$,
  'P0001', 'KX008', 'March while February is open: KX008, months close in order');
select is((public.period_checklist(pg_temp.month_id(3)) ->> 'earlier_open')::int, 1, 'The checklist of March counts the open February');
select throws_ok($$select public.seal_period(pg_temp.month_id(2), '   ')$$,
  'P0001', 'KX016', 'A blank reason: KX016');
select throws_ok($$select public.seal_period(pg_temp.month_id(2), null)$$,
  'P0001', 'KX016', 'No reason: KX016');

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select is((public.period_checklist(pg_temp.month_id(2)) ->> 'debit'), '150.50', 'The owner reads the checklist: 150.50 posted in February');
select throws_ok($$select public.seal_period(pg_temp.month_id(2), 'Mbyllje')$$,
  'P0001', 'KX006', 'The owner (view only) can''t seal: KX006');

select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.seal_period(pg_temp.month_id(2), 'Mbyllje')$$,
  'P0001', 'KX006', 'B can''t seal a month of A''s company: KX006');
select throws_ok($$select public.period_checklist(pg_temp.month_id(2))$$,
  'P0001', 'KX006', 'B can''t read the checklist of A''s month: KX006');
select throws_ok($$select public.seal_period('00000000-0000-0000-0000-000000000000', 'Mbyllje')$$,
  'P0001', 'KX006', 'An unknown month: KX006, the same as another company''s');
select is((select count(*)::int from public.periods where company_id = current_setting('test.furra')::uuid), 0,
  'B sees none of A''s months');

-- A draft invoice and an entry draft dated in February block it
reset role;
insert into public.partners (id, company_id, name, kind)
values ('c0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Hotel Bjeshka', 'customer');
insert into public.invoices (id, company_id, kind, partner_id, number, issue_date)
values ('f0000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'sales',
  'c0000000-0000-0000-0000-000000000001', 'draft-1', '2026-02-25');
insert into public.entry_drafts (id, company_id, source, entry_date, description)
values ('f0000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'manual', '2026-02-26', 'Qiraja');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444"}', true);
select is((select c ->> 'draft_invoices' || '/' || (c ->> 'open_drafts') || '/' || (c ->> 'ready')
           from public.period_checklist(pg_temp.month_id(2)) as c),
  '1/1/false', 'The checklist counts the draft invoice and the entry draft of February');
select throws_ok($$select public.seal_period(pg_temp.month_id(2), 'Mbyllje')$$,
  'P0001', 'KX009', 'February with a draft invoice and an entry draft: KX009');
reset role;
delete from public.invoices where id = 'f0000000-0000-0000-0000-000000000001';
set local role authenticated;
select throws_ok($$select public.seal_period(pg_temp.month_id(2), 'Mbyllje')$$,
  'P0001', 'KX009', 'February with only the entry draft left: still KX009');
reset role;
delete from public.entry_drafts where id = 'f0000000-0000-0000-0000-000000000002';

-- Balances that don't match the journal block it too
update public.account_balances set debit = debit + 1
where period_id = pg_temp.month_id(2)
  and account_id = (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '2650');
set local role authenticated;
select is((public.period_checklist(pg_temp.month_id(2)) ->> 'trial_balance_ok')::boolean, false,
  'A trial balance that doesn''t balance shows in the checklist');
select throws_ok($$select public.seal_period(pg_temp.month_id(2), 'Mbyllje')$$,
  'P0001', 'KX009', 'A trial balance that doesn''t balance: KX009');
reset role;
update public.account_balances set debit = debit - 1
where period_id = pg_temp.month_id(2)
  and account_id = (select a.id from public.accounts a where a.company_id = current_setting('test.furra')::uuid and a.code = '2650');

-- ---------------------------------------------------------------------------
-- The accountant seals February
-- ---------------------------------------------------------------------------
set local role authenticated;
select is((public.period_checklist(pg_temp.month_id(2)) ->> 'ready')::boolean, true, 'With nothing left open, February is ready');
select set_config('test.sealed', public.seal_period(pg_temp.month_id(2), 'TVSH u dorëzua')::text, true);
select is(current_setting('test.sealed')::jsonb ->> 'month_hash',
  encode(sha256(convert_to(
    (select string_agg(e.hash, chr(10) order by e.seq) from public.journal_entries e
     where e.id in (current_setting('test.e1')::uuid, current_setting('test.e2')::uuid)), 'UTF8')), 'hex'),
  'The month hash covers February''s two entries only, in seq order');
select is(current_setting('test.sealed')::jsonb ->> 'checkpoint_hash',
  (select e.hash from public.journal_entries e where e.id = current_setting('test.e3')::uuid),
  'The checkpoint is the chain head at sealing: the March entry, posted last');
select is((select p.month_hash || '|' || p.sealed_by from public.periods p where p.id = pg_temp.month_id(2)),
  (current_setting('test.sealed')::jsonb ->> 'month_hash') || '|44444444-4444-4444-4444-444444444444',
  'The month stores the month hash and the accountant who sealed it');
reset role;
select is((select count(*)::int from public.audit_log l
           where l.entity = 'periods' and l.entity_id = pg_temp.month_id(2) and l.action = 'seal'
             and l.user_id = '44444444-4444-4444-4444-444444444444'), 1, 'The seal is in the audit log');
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Nothing goes into a sealed month
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.sale('2026-02-28', '5.00')$$,
  'P0001', 'KX004', 'Posting into the sealed February: KX004');
select throws_ok($$select public.reverse_entry(current_setting('test.e1')::uuid, '2026-02-28', 'Gabim')$$,
  'P0001', 'KX004', 'A Storno dated in the sealed February: KX004');
select lives_ok($$select public.reverse_entry(current_setting('test.e1')::uuid, '2026-03-02', 'Gabim')$$,
  'A Storno of a February entry dated in the open March works');
reset role;
select throws_ok(
  $$insert into public.journal_entries (company_id, period_id, seq, entry_no, entry_date, description, source, prev_hash, hash)
    values (current_setting('test.furra')::uuid, pg_temp.month_id(2), 999, 'X', '2026-02-28', 'X', 'manual', repeat('0', 64), repeat('0', 64))$$,
  'P0001', 'KX004', 'Even a direct insert into a sealed month is refused, by the trigger: KX004');
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole after the seals');

select * from finish();
rollback;
