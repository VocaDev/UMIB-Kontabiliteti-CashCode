-- Kontix #178: seal_period seals a month in order, for an admin or accountant, with who, when, why,
-- the chain head and the month hash; nothing is posted into a sealed month afterwards.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- Fixture: A is admin of Furra, C its accountant, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('5ea10000-0000-0000-0000-00000000000a', 'a@seal.test'),
  ('5ea10000-0000-0000-0000-00000000000b', 'b@seal.test'),
  ('5ea10000-0000-0000-0000-00000000000c', 'c@seal.test'),
  ('5ea10000-0000-0000-0000-00000000000d', 'o@seal.test');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, false, null, 2026)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '5ea10000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '5ea10000-0000-0000-0000-00000000000d', 'owner');

create function pg_temp.period(p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and month = p_month
$$;
create function pg_temp.sale(p_date text, p_amount text) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2610'), 'debit', p_amount),
    jsonb_build_object('account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '7010'), 'credit', p_amount))
$$;

-- Two sales in September and one in October.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000a"}', true);
select set_config('test.sep1', public.post_entry(current_setting('test.furra')::uuid, '2026-09-10', 'Shitje 1', pg_temp.sale('2026-09-10', '10.00'), 'manual')::text, true);
select public.post_entry(current_setting('test.furra')::uuid, '2026-09-20', 'Shitje 2', pg_temp.sale('2026-09-20', '20.00'), 'manual');
select public.post_entry(current_setting('test.furra')::uuid, '2026-10-05', 'Shitje 3', pg_temp.sale('2026-10-05', '30.00'), 'manual');

-- ---------------------------------------------------------------------------
-- Who may seal
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.seal_period(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.seal_period(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.seal_period(uuid, text)', 'execute'),
  'Only signed-in users may call seal_period');
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.seal_period(pg_temp.period(1), 'Mbyllja')$$, 'P0001', 'KX006', 'The owner (CEO) can''t seal: KX006');
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.seal_period(pg_temp.period(1), 'Mbyllja')$$, 'P0001', 'KX006', 'B can''t seal A''s month: KX006');
select throws_ok($$select public.seal_period('00000000-0000-0000-0000-000000000000', 'Mbyllja')$$, 'P0001', 'KX006',
  'An unknown month looks like someone else''s: KX006');
select throws_ok($$update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'x' where id = pg_temp.period(1)$$,
  '42501', null, 'Nobody seals by writing the table: only seal_period');

-- ---------------------------------------------------------------------------
-- In order, with a reason
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000a"}', true);
select throws_ok($$select public.seal_period(pg_temp.period(9), 'TVSH u dorëzua')$$, 'P0001', 'KX008',
  'September can''t be sealed while January to August are open: KX008');
select throws_ok($$select public.seal_period(pg_temp.period(1), '  ')$$, '22023', null, 'A seal needs a reason');
select is((select status from public.periods where id = pg_temp.period(1)), 'open', 'The refused seals changed nothing');

-- The accountant seals January to August, which have no entries.
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000c"}', true);
select lives_ok($$select public.seal_period(pg_temp.period(m), 'Pa lëvizje') from generate_series(1, 8) as m$$,
  'The accountant seals January to August in order');
select is((select count(*)::int from public.periods where company_id = current_setting('test.furra')::uuid and year = 2026 and status = 'sealed'), 8,
  'Eight months are sealed');
select is((select month_hash from public.periods where id = pg_temp.period(1)), encode(sha256(''::bytea), 'hex'),
  'A month without entries gets the SHA-256 of an empty text');

-- ---------------------------------------------------------------------------
-- September: the month hash, the checkpoint, who, when, why
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000a"}', true);
select set_config('test.hash', public.seal_period(pg_temp.period(9), 'TVSH u dorëzua')::text, true);
reset role;
select is(current_setting('test.hash'),
  (select encode(sha256(convert_to(string_agg(e.hash, chr(10) order by e.seq), 'UTF8')), 'hex')
   from public.journal_entries e where e.period_id = pg_temp.period(9)),
  'The month hash is SHA-256 over September''s two entry hashes, in seq order, joined with a new line');
select is((select (status, month_hash = current_setting('test.hash'), sealed_by::text, sealed_at is not null, seal_reason)::text
           from public.periods where id = pg_temp.period(9)),
  '(sealed,t,5ea10000-0000-0000-0000-00000000000a,t,"TVSH u dorëzua")', 'September is sealed with who, when, why and its hash');
select is((select checkpoint_hash from public.periods where id = pg_temp.period(9)),
  (select last_hash from public.chain_heads where company_id = current_setting('test.furra')::uuid),
  'The checkpoint is the chain head at sealing (October''s entry included)');
select ok(current_setting('test.hash') <> (select checkpoint_hash from public.periods where id = pg_temp.period(9)),
  'The month hash proves September alone, unlike the chain head');
select is((select count(*)::int from public.audit_log where action = 'seal' and entity = 'periods'
           and entity_id = pg_temp.period(9) and data ->> 'month_hash' = current_setting('test.hash')), 1,
  'The seal is in the audit log with its hash');

-- ---------------------------------------------------------------------------
-- Nothing more goes into September
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ea10000-0000-0000-0000-00000000000a"}', true);
select throws_ok($$select public.seal_period(pg_temp.period(9), 'Përsëri')$$, 'P0001', 'KX004', 'A second seal: KX004');
select throws_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-09-30', 'Vonë', pg_temp.sale('2026-09-30', '5.00'), 'manual')$$,
  'P0001', 'KX004', 'Posting into a sealed month: KX004');
select throws_ok($$select public.reverse_entry(current_setting('test.sep1')::uuid, '2026-09-25', 'Gabim')$$,
  'P0001', 'KX004', 'A Storno dated in the sealed month: KX004');
select lives_ok($$select public.reverse_entry(current_setting('test.sep1')::uuid, '2026-10-06', 'Gabim')$$,
  'A Storno of a September entry goes into October, which is open');
select is((select month_hash from public.periods where id = pg_temp.period(9)), current_setting('test.hash'),
  'September''s hash didn''t change');

-- The second half of the guard: a row written straight into a sealed month is refused too, whatever writes it.
reset role;
select throws_ok($$insert into public.journal_entries (company_id, period_id, seq, entry_no, entry_date, description, source,
    prev_hash, hash) values (current_setting('test.furra')::uuid, pg_temp.period(9), 999, 'X-1', '2026-09-30', 'X', 'manual',
    repeat('0', 64), repeat('0', 64))$$,
  'P0001', 'KX004', 'Even the database owner can''t write an entry into a sealed month');

-- October is next in order; B's months are untouched.
set local role authenticated;
select lives_ok($$select public.seal_period(pg_temp.period(10), 'Tetori')$$, 'October can be sealed after September');
select is((select count(*)::int from public.periods where company_id = current_setting('test.market')::uuid and status = 'sealed'), 0,
  'B''s months are untouched');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

select * from finish();
rollback;
