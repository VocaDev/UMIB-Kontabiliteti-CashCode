-- Kontix #388: record_draft saves and posts a form's entry in one step, so a refused one leaves no draft.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Fixture, as the migration owner. A is admin of Furra, K its accountant, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('38800000-0000-0000-0000-00000000000a', 'a@record-draft.test'),
  ('38800000-0000-0000-0000-00000000000b', 'b@record-draft.test'),
  ('38800000-0000-0000-0000-00000000000c', 'k@record-draft.test'),
  ('38800000-0000-0000-0000-00000000000d', 'o@record-draft.test');
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '38800000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '38800000-0000-0000-0000-00000000000d', 'owner');

-- An expense of 118.00 with 18% VAT, paid in cash, as the plain form sends it. p_vat false: no VAT line.
create function pg_temp.expense(p_company text, p_date text, p_vat boolean default true) returns jsonb language sql as $$
  select jsonb_build_object('company_id', c.id, 'entry_date', p_date, 'description', 'Rryma e muajit', 'source', 'manual',
    'lines', case when p_vat then jsonb_build_array(
      jsonb_build_object('account_id', a6.id, 'debit', '100.00', 'credit', '0.00', 'vat_code_id', v.id, 'vat_role', 'base'),
      jsonb_build_object('account_id', a47.id, 'debit', '18.00', 'credit', '0.00', 'vat_code_id', v.id, 'vat_role', 'tax'),
      jsonb_build_object('account_id', a2.id, 'debit', '0.00', 'credit', '118.00'))
    else jsonb_build_array(
      jsonb_build_object('account_id', a6.id, 'debit', '50.00', 'credit', '0.00'),
      jsonb_build_object('account_id', a2.id, 'debit', '0.00', 'credit', '50.00')) end)
  from (select current_setting(p_company)::uuid as id) c
  join public.accounts a6 on a6.company_id = c.id and a6.code = '6200'
  join public.accounts a47 on a47.company_id = c.id and a47.code = '4710'
  join public.accounts a2 on a2.company_id = c.id and a2.code = '2650'
  join public.vat_codes v on v.code = 'in_18';
$$;

-- October's VAT is declared and September is sealed; both are the months a refused entry had its date in.
insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, boxes)
select p.company_id, p.id, 'EDI-388', 0, 0, 0, '{}' from public.periods p
where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month = 10;
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'Mbyllur'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000a"}', true);

select isnt(public.record_draft('38810000-0000-0000-0000-000000000001', pg_temp.expense('test.furra', '2026-11-05')), null,
  'An expense in an open month is saved and posted in one call');
select is((select status || ' ' || source || ' ' || description from public.entry_drafts where id = '38810000-0000-0000-0000-000000000001'),
  'posted manual Rryma e muajit', 'Its draft has the form''s id and is posted');
select is((select count(*) || ' ' || sum(l.debit)::text from public.journal_lines l join public.entry_drafts d on d.entry_id = l.entry_id
           where d.id = '38810000-0000-0000-0000-000000000001'), '3 118.00', 'with the three lines');

-- ---- A lost answer: the same form again ----
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000001', pg_temp.expense('test.furra', '2026-11-05'))$$,
  'P0001', 'KX010', 'The same form sent again is posted already');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.furra')::uuid), 1,
  'and nothing is posted twice');

-- ---- Refused for good: nothing is left ----
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000002', pg_temp.expense('test.furra', '2026-10-05'))$$,
  'P0001', 'KX013', 'An expense with VAT in a declared month is refused');
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000002', pg_temp.expense('test.furra', '2026-09-05'))$$,
  'P0001', 'KX004', 'and one in a sealed month');
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000002', pg_temp.expense('test.furra', '2030-01-05'))$$,
  'P0001', 'KX005', 'and one in a month that doesn''t exist');
select is((select count(*)::int from public.entry_drafts where company_id = current_setting('test.furra')::uuid and status <> 'posted'), 0,
  'No draft is left after the three refusals');
select is((select (public.period_checklist(p.id) ->> 'open_drafts')::int from public.periods p
           where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month = 10), 0,
  'so October''s checklist has no open draft');
select lives_ok($$select public.record_draft('38810000-0000-0000-0000-000000000002', pg_temp.expense('test.furra', '2026-11-06'))$$,
  'The same form with another date is then posted');
select lives_ok($$select public.record_draft('38810000-0000-0000-0000-000000000003', pg_temp.expense('test.furra', '2026-10-06', false))$$,
  'An expense without VAT may still go in a declared month');

-- ---- Who may ----
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000c"}', true);
select lives_ok($$select public.record_draft('38810000-0000-0000-0000-000000000004', pg_temp.expense('test.furra', '2026-11-07'))$$,
  'The accountant records too');
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000005', pg_temp.expense('test.furra', '2026-11-07'))$$,
  'P0001', 'KX006', 'The owner (CEO) may not');
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000006', jsonb_build_object('company_id', current_setting('test.furra'),
  'entry_date', '2026-11-07', 'description', 'x', 'lines', '[]'::jsonb))$$,
  'P0001', 'KX006', 'nor another company''s admin');
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000001', pg_temp.expense('test.market', '2026-11-07'))$$,
  'P0001', 'KX006', 'nor may anyone take the id of another company''s draft');

-- ---- A saved draft that still waits, and an AI draft ----
reset role;
insert into public.entry_drafts (id, company_id, source, entry_date, description) values
  ('38810000-0000-0000-0000-000000000007', current_setting('test.furra')::uuid, 'manual', '2026-10-07', 'E vjetër'),
  ('38810000-0000-0000-0000-000000000008', current_setting('test.furra')::uuid, 'ai', '2026-11-07', 'Nga AI');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"38800000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.record_draft('38810000-0000-0000-0000-000000000007', pg_temp.expense('test.furra', '2026-11-08'))$$,
  'An id whose draft was saved but not posted posts that draft');
select throws_ok($$select public.record_draft('38810000-0000-0000-0000-000000000008', pg_temp.expense('test.furra', '2026-11-08'))$$,
  'P0001', 'KX010', 'An AI draft isn''t recorded this way');
select throws_ok($$select public.record_draft(null, pg_temp.expense('test.furra', '2026-11-08'))$$, 'P0001', 'KX006', 'Without an id it is refused');
select is(public.verify_chain(current_setting('test.furra')::uuid), null, 'The chain of the entries is whole');

select * from finish();
rollback;
