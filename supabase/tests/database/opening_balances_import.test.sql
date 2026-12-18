-- Kontix #232: the opening balances from a file. confirm_import posts one balanced opening entry through
-- save_draft and post_draft, refuses a second one in any year, and saves nothing for a bad file.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- Fixture, as the migration owner. Furra: A admin, O owner (CEO). Market: B admin. Both books from 2026.
insert into auth.users (id, email) values
  ('7c000000-0000-0000-0000-000000000001', 'a@opening.test'),
  ('7c000000-0000-0000-0000-000000000002', 'o@opening.test'),
  ('7c000000-0000-0000-0000-000000000003', 'b@opening.test');
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000003"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000001"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '7c000000-0000-0000-0000-000000000002', 'owner');
insert into public.partners (company_id, name, nui, kind) values
  (current_setting('test.furra')::uuid, 'Mensa Bliri', '811111111', 'customer'),
  (current_setting('test.furra')::uuid, 'Mulliri Guri', '822222222', 'supplier');
-- January is sealed, so the opening entry goes on the first day of February.
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Mbyllur'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 1;

-- A batch as the import job leaves it: read, with its rows (row_no is the CSV line).
create function pg_temp.batch(p_company text, p_rows jsonb, p_kind text default 'opening_balances') returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.import_batches (company_id, kind, file_name, status, file_sha256)
  values (current_setting(p_company)::uuid, p_kind, 'gjendja.csv', 'ready', encode(sha256(convert_to(p_rows::text, 'UTF8')), 'hex'))
  returning id into v_id;
  insert into public.import_rows (company_id, batch_id, row_no, fields, error_code)
  select current_setting(p_company)::uuid, v_id, (r ->> 'row_no')::int, r -> 'fields', r ->> 'error_code'
  from jsonb_array_elements(p_rows) r;
  return v_id;
end;
$$;
create function pg_temp.row(p_no int, p_code text, p_debit text, p_credit text, p_nui text default null) returns jsonb
language sql as $$
  select jsonb_build_object('row_no', p_no, 'fields', jsonb_build_object('code', p_code, 'debit', p_debit,
    'credit', p_credit, 'partner_nui', p_nui));
$$;
-- The four lines of the sample file, with the chart's capital account.
create function pg_temp.four() returns jsonb language sql as $$
  select jsonb_build_array(pg_temp.row(2, '2610', '1000.00', '0.00'), pg_temp.row(3, '2410', '350.50', '0.00', '811111111'),
    pg_temp.row(4, '4010', '0.00', '200.00', '822222222'), pg_temp.row(5, '3010', '0.00', '1150.50'));
$$;
create function pg_temp.openings() returns bigint language sql as $$
  select count(*) from public.journal_entries
  where company_id = current_setting('test.furra')::uuid and source = 'opening';
$$;
select set_config('test.good', pg_temp.batch('test.furra', pg_temp.four())::text, true);
select set_config('test.again', pg_temp.batch('test.furra', pg_temp.four())::text, true);
select set_config('test.bad', pg_temp.batch('test.furra', pg_temp.four() || jsonb_build_array(
  jsonb_build_object('row_no', 6, 'fields', jsonb_build_object('code', '2620', 'debit', '0.00', 'credit', '0.00'),
                     'error_code', 'zero_amount')))::text, true);
select set_config('test.unknown', pg_temp.batch('test.furra', jsonb_build_array(pg_temp.row(2, '2610', '10.00', '0.00'),
  pg_temp.row(3, '9999', '0.00', '10.00')))::text, true);
select set_config('test.stranger', pg_temp.batch('test.furra', jsonb_build_array(pg_temp.row(2, '2410', '10.00', '0.00', '899999999'),
  pg_temp.row(3, '3010', '0.00', '10.00')))::text, true);
select set_config('test.unbalanced', pg_temp.batch('test.furra', jsonb_build_array(pg_temp.row(2, '2610', '10.00', '0.00'),
  pg_temp.row(3, '3010', '0.00', '9.99')))::text, true);
select set_config('test.income', pg_temp.batch('test.furra', jsonb_build_array(pg_temp.row(2, '2610', '10.00', '0.00'),
  pg_temp.row(3, '7010', '0.00', '10.00')))::text, true);
select set_config('test.cost', pg_temp.batch('test.furra', jsonb_build_array(pg_temp.row(2, '6600', '10.00', '0.00'),
  pg_temp.row(3, '3010', '0.00', '10.00')))::text, true);
select set_config('test.empty', pg_temp.batch('test.furra', '[]'::jsonb)::text, true);
select set_config('test.market_batch', pg_temp.batch('test.market', jsonb_build_array(pg_temp.row(2, '2610', '50.00', '0.00'),
  pg_temp.row(3, '3010', '0.00', '50.00')))::text, true);
grant execute on function pg_temp.openings() to authenticated;

-- ---------------------------------------------------------------------------
-- The kind
-- ---------------------------------------------------------------------------
select lives_ok($$insert into public.import_batches (company_id, kind, file_name) values
  (current_setting('test.furra')::uuid, 'opening_balances', 'gjendja-2.csv')$$,
  'An opening_balances batch can be started, without a bank account');
select throws_ok($$insert into public.import_batches (company_id, kind, file_name) values
  (current_setting('test.furra')::uuid, 'invoices', 'x.csv')$$, '23514', null, 'An unknown kind is still refused');

-- ---------------------------------------------------------------------------
-- Who may confirm
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000002"}', true);
select throws_ok($$select public.confirm_import(current_setting('test.good')::uuid)$$, 'P0001', 'KX006',
  'The owner (CEO) can''t confirm: KX006');
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000003"}', true);
select throws_ok($$select public.confirm_import(current_setting('test.good')::uuid)$$, 'P0001', 'KX006',
  'Company B can''t confirm A''s batch: KX006');
select is((select count(*) from public.import_batches where company_id = current_setting('test.furra')::uuid), 0::bigint,
  'nor see A''s batches');

-- ---------------------------------------------------------------------------
-- Files that save nothing
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000001"}', true);
select throws_ok($$select public.confirm_import(current_setting('test.bad')::uuid)$$, 'P0001', 'KX015',
  'A file with a bad row: KX015');
select throws_ok($$select public.confirm_import(current_setting('test.unknown')::uuid)$$, 'P0001', 'KX015',
  'An account code the company doesn''t have: KX015');
select throws_ok($$select public.confirm_import(current_setting('test.income')::uuid)$$, 'P0001', 'KX015',
  'An income account in an opening balance: KX015');
select throws_ok($$select public.confirm_import(current_setting('test.cost')::uuid)$$, 'P0001', 'KX015',
  'and an expense account: KX015');
select throws_ok($$select public.confirm_import(current_setting('test.stranger')::uuid)$$, 'P0001', 'KX015',
  'A partner NUI the company doesn''t know: KX015');
select throws_ok($$select public.confirm_import(current_setting('test.empty')::uuid)$$, 'P0001', 'KX015',
  'A file with no rows: KX015');
select throws_ok($$select public.confirm_import(current_setting('test.unbalanced')::uuid)$$, 'P0001', 'KX001',
  'Debit 10.00 against credit 9.99: KX001 from the ledger');
select is(pg_temp.openings() || '/' || (select count(*) from public.entry_drafts where company_id = current_setting('test.furra')::uuid)
          || '/' || (select count(*) from public.import_batches where company_id = current_setting('test.furra')::uuid and status = 'confirmed'),
  '0/0/0', 'and none of them saved an entry, a draft or a confirmed batch');

-- ---------------------------------------------------------------------------
-- The four-line file
-- ---------------------------------------------------------------------------
select is(public.confirm_import(current_setting('test.good')::uuid), 4, 'The four-line file is confirmed: 4 lines');
select is((select count(*) || ':' || min(entry_date)::text || ':' || min(description) from public.journal_entries
           where company_id = current_setting('test.furra')::uuid and source = 'opening'),
  '1:2026-02-01:Gjendja fillestare', 'One opening entry, on the first day of the first open month');
select is((select sum(l.debit) || '=' || sum(l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
           where e.company_id = current_setting('test.furra')::uuid and e.source = 'opening'),
  '1350.50=1350.50', 'Its debit equals its credit');
select is((select string_agg(a.code || ':' || l.debit || ':' || l.credit || ':' || coalesce(p.nui, '-'), ',' order by l.line_no)
           from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
           join public.accounts a on a.id = l.account_id left join public.partners p on p.id = l.partner_id
           where e.company_id = current_setting('test.furra')::uuid and e.source = 'opening'),
  '2610:1000.00:0.00:-,2410:350.50:0.00:811111111,4010:0.00:200.00:822222222,3010:0.00:1150.50:-',
  'The lines follow the file, with the partners found by NUI');
select is((select d.source || ':' || d.status || ':' || (d.entry_id = e.id)::text from public.entry_drafts d
           join public.journal_entries e on e.company_id = d.company_id and e.source = 'opening'
           where d.company_id = current_setting('test.furra')::uuid),
  'opening:posted:true', 'It went through a draft of source opening, kept as posted, like the form');
select is((select b.status || ':' || (l.data ->> 'kind') || ':' || (l.data ->> 'added') || ':' || ((l.data ->> 'entry_id') is not null)::text
           from public.import_batches b join public.audit_log l on l.entity_id = b.id and l.action = 'import'
           where b.id = current_setting('test.good')::uuid),
  'confirmed:opening_balances:4:true', 'The batch is confirmed and the audit row names the entry');
select is(public.verify_chain(current_setting('test.furra')::uuid), null, 'The chain is whole');

-- ---------------------------------------------------------------------------
-- A second one
-- ---------------------------------------------------------------------------
select throws_ok($$select public.confirm_import(current_setting('test.good')::uuid)$$, 'P0001', 'KX010',
  'The same batch again: KX010');
select throws_ok($$select public.confirm_import(current_setting('test.again')::uuid)$$, 'P0001', 'KX010',
  'The same file in a new batch, a second opening entry for 2026: KX010');
select is(pg_temp.openings(), 1::bigint, 'still one opening entry');

-- With 2026 sealed the first open month is January 2027: the opening entry of 2026 still counts.
savepoint next_year;
reset role;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Mbyllur'
where company_id = current_setting('test.furra')::uuid and year = 2026 and status = 'open';
select is((select min(year * 100 + month) from public.periods where company_id = current_setting('test.furra')::uuid and status = 'open'),
  202701, 'The next open month is in 2027');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000001"}', true);
select throws_ok($$select public.confirm_import(current_setting('test.again')::uuid)$$, 'P0001', 'KX010',
  'A second opening entry in another year, with the first not reversed: KX010');
rollback to savepoint next_year;

-- Once the opening entry is reversed (Storno), the file can be imported again.
select ok(public.reverse_entry((select id from public.journal_entries where company_id = current_setting('test.furra')::uuid
                                and source = 'opening'), '2026-02-02', 'Gabim në skedar') is not null,
  'The opening entry is reversed');
select is(public.confirm_import(current_setting('test.again')::uuid) || ':' || pg_temp.openings(), '4:2',
  'and the file in a new batch is posted again: a reversed opening entry doesn''t count');

-- Company B's own file is B's business.
select set_config('request.jwt.claims', '{"sub":"7c000000-0000-0000-0000-000000000003"}', true);
select is(public.confirm_import(current_setting('test.market_batch')::uuid), 2, 'B confirms its own opening file');

select * from finish();
rollback;
