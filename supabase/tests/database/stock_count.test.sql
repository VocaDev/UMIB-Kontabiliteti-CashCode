-- Kontix #392: post_stock_count posts the cost of the goods sold from what is left; a count can be reversed and done
-- again; an earlier month can't be counted under a later one; never more than the books have.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('8a000000-0000-0000-0000-000000000001', 'a@stock.kontix'),
  ('8a000000-0000-0000-0000-000000000002', 'b@stock.kontix'),
  ('8a000000-0000-0000-0000-000000000003', 'o@stock.kontix');
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-000000000001"}', true);
select set_config('test.a', public.create_company('Dyqani Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-000000000002"}', true);
select set_config('test.b', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.a')::uuid, '8a000000-0000-0000-0000-000000000003', 'owner');

create function pg_temp.acc(p_code text) returns uuid language sql as $$
  select a.id from public.accounts a where a.company_id = current_setting('test.a')::uuid and a.code = p_code;
$$;
create function pg_temp.per(p_month int) returns uuid language sql as $$
  select id from public.periods where company_id = current_setting('test.a')::uuid and year = 2026 and month = p_month;
$$;
create function pg_temp.balance(p_code text) returns numeric language sql as $$
  select coalesce(sum(l.debit - l.credit), 0) from public.journal_lines l where l.account_id = pg_temp.acc(p_code);
$$;
-- book sales counted/sold left later
create function pg_temp.month(p_month int) returns text language sql as $$
  select m.book || ' ' || m.sales || ' ' || coalesce(m.counted::text, '-') || '/' || coalesce(m.sold::text, '-') || ' ' || m.left_now || ' ' || m.later_counted
  from public.stock_month(pg_temp.per(p_month)) m;
$$;
create function pg_temp.post(p_date date, p_debit text, p_credit text, p_amount text) returns uuid language sql as $$
  select public.post_entry(current_setting('test.a')::uuid, p_date, 'Prova', jsonb_build_array(
    jsonb_build_object('account_id', pg_temp.acc(p_debit), 'debit', p_amount), jsonb_build_object('account_id', pg_temp.acc(p_credit), 'credit', p_amount)));
$$;
grant execute on all functions in schema pg_temp to authenticated;

select ok(not has_table_privilege('authenticated', 'public.stock_counts', 'insert')
  and not has_table_privilege('authenticated', 'public.stock_counts', 'update')
  and not has_table_privilege('anon', 'public.stock_counts', 'select'), 'Nobody writes a count directly');
select ok(not has_function_privilege('anon', 'public.post_stock_count(uuid, numeric)', 'execute')
  and not has_function_privilege('anon', 'public.stock_month(uuid)', 'execute'), 'Not for visitors');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-000000000001"}', true);
-- October: goods for 1,000.00 and sales of 900.00. November: goods for 500.00 more.
select pg_temp.post('2026-10-03', '2100', '2610', '1000.00');
select pg_temp.post('2026-10-20', '2650', '7010', '900.00');
select pg_temp.post('2026-11-04', '2100', '2610', '500.00');

select is(pg_temp.month(10), '1000.00 900.00 -/- 1000.00 false', 'October has 1,000.00 of goods to count, not November''s');
select throws_ok($$select public.post_stock_count(pg_temp.per(10), 1000.01)$$, 'P0001', 'KX007', 'Never more than the books have');
select throws_ok($$select public.post_stock_count(pg_temp.per(10), -1)$$, 'P0001', 'KX007', 'nor less than nothing');
select throws_ok($$select public.post_stock_count(pg_temp.per(10), 1.005)$$, 'P0001', 'KX007', 'nor half a cent');
select throws_ok($$select public.post_stock_count(pg_temp.per(10), null)$$, 'P0001', 'KX007', 'A count is needed');
select set_config('test.oct', public.post_stock_count(pg_temp.per(10), 400)::text, true);
select is(pg_temp.month(10), '1000.00 900.00 400.00/600.00 400.00 false', '1,000.00 - 400.00 left = 600.00 sold');
select is((select e.source || ' ' || e.entry_date || ' ' || string_agg(a.code || ':' || l.debit || '/' || l.credit, ',' order by l.line_no)
           from public.stock_counts c join public.journal_entries e on e.id = c.entry_id join public.journal_lines l on l.entry_id = e.id
           join public.accounts a on a.id = l.account_id where c.id = current_setting('test.oct')::uuid group by e.id),
  'stock 2026-10-31 6030:600.00/0.00,2100:0.00/600.00', 'The cost goes to 6030, on the last day of the month');
select throws_ok($$select public.post_stock_count(pg_temp.per(10), 300)$$, 'P0001', 'KX010', 'Once a month');
select is(pg_temp.month(11), '900.00 0.00 -/- 900.00 false', 'November starts with what October left');

-- A count equal to the books posts nothing and doesn't block a new one
select lives_ok($$select public.post_stock_count(pg_temp.per(11), 900)$$, 'Nothing was sold in November');
select is((select count(*)::int from public.stock_counts where period_id = pg_temp.per(11) and entry_id is null), 1, 'It is remembered without an entry');
select set_config('test.nov', public.post_stock_count(pg_temp.per(11), 850)::text, true);
select is(pg_temp.month(11), '900.00 0.00 850.00/50.00 850.00 false', 'A second look finds 50.00 gone');

-- Storno: October under November
select is(pg_temp.month(10), '1000.00 900.00 400.00/600.00 400.00 true', 'October knows that November is counted');
select lives_ok(format('select public.reverse_entry(%L, %L, %L)', (select entry_id from public.stock_counts where id = current_setting('test.oct')::uuid), '2026-12-05', 'gabim'), 'October''s count is reversed, in December');
select is(pg_temp.month(10), '1000.00 900.00 -/- 1000.00 true', 'October waits for a count again, although the Storno has a later date');
select throws_ok($$select public.post_stock_count(pg_temp.per(10), 300)$$, 'P0001', 'KX034', 'Not under a later count');
select lives_ok(format('select public.reverse_entry(%L, %L, %L)', (select entry_id from public.stock_counts where id = current_setting('test.nov')::uuid), '2026-11-30', 'gabim'), 'November''s is reversed too');
select public.post_stock_count(pg_temp.per(10), 300);
select public.post_stock_count(pg_temp.per(11), 250);
select is(pg_temp.balance('2100') || ' ' || pg_temp.balance('6030'), '250.00 1250.00', 'In the end the books hold exactly what was counted');

-- Goods posted after the count
select pg_temp.post('2026-11-28', '2100', '2610', '70.00');
select is(pg_temp.month(11), '870.00 0.00 250.00/550.00 320.00 false', 'What came after the count shows: 320.00 in the books, 250.00 counted');

-- Who may
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-000000000003"}', true);
select is((select count(*)::int from public.stock_month(pg_temp.per(12))), 1, 'The CEO reads the month');
select throws_ok($$select public.post_stock_count(pg_temp.per(12), 1)$$, 'P0001', 'KX006', 'but doesn''t count');
select set_config('test.dec', pg_temp.per(12)::text, true);
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-000000000002"}', true);
select is((select count(*)::int from public.stock_month(current_setting('test.dec')::uuid)), 0, 'Another company sees nothing');
select throws_ok(format('select public.post_stock_count(%L, 1)', current_setting('test.dec')), 'P0001', 'KX006', 'and counts nothing');
reset role;
select throws_ok($$update public.stock_counts set counted = 1$$, 'P0001', 'KX011', 'Counts are append-only');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Prova' where id = pg_temp.per(12);
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-000000000001"}', true);
set local role authenticated;
select throws_ok($$select public.post_stock_count(pg_temp.per(12), 1)$$, 'P0001', 'KX004', 'Not in a sealed month');

select * from finish();
rollback;
