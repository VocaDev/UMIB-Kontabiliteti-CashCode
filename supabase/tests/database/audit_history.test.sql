-- #241: exercise the actual posting, reversal and month-seal audit writers under RLS.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values
  ('a7100000-0000-4000-8000-000000000001', 'audit-a@kontix.test'),
  ('a7100000-0000-4000-8000-000000000002', 'audit-b@kontix.test');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a7100000-0000-4000-8000-000000000001"}', true);
select set_config('test.audit_company', public.create_company('Audit Trail A', null, null, false, null, 2026)::text, true);
select set_config('test.audit_month', (select id from public.periods
  where company_id = current_setting('test.audit_company')::uuid and year = 2026 and month = 1)::text, true);
select set_config('test.audit_expense', public.post_entry(current_setting('test.audit_company')::uuid,
  '2026-01-10', 'Materiale zyre', jsonb_build_array(
    jsonb_build_object('account_id', (select id from public.accounts
      where company_id = current_setting('test.audit_company')::uuid and code = '6600'), 'debit', '25.00'),
    jsonb_build_object('account_id', (select id from public.accounts
      where company_id = current_setting('test.audit_company')::uuid and code = '2650'), 'credit', '25.00')
  ))::text, true);
select set_config('test.audit_reversal',
  public.reverse_entry(current_setting('test.audit_expense')::uuid, '2026-01-11', 'Korrigjim')::text, true);
select public.seal_period(current_setting('test.audit_month')::uuid, 'Mbyllja e janarit');

select is((select count(*)::int from public.audit_log
 where entity_id = current_setting('test.audit_expense')::uuid and entity = 'journal_entries'
 and action = 'post' and user_id = auth.uid()), 1, 'The expense has one audit event with the correct actor');
select is((select count(*)::int from public.audit_log
 where entity_id = current_setting('test.audit_reversal')::uuid and entity = 'journal_entries'
 and action = 'post' and data->>'source' = 'reversal' and user_id = auth.uid()), 1,
 'The reversal is a posted reversal event with the correct actor');
select is((select count(*)::int from public.audit_log
 where entity_id = current_setting('test.audit_month')::uuid and entity = 'periods'
 and action = 'seal' and user_id = auth.uid()), 1, 'The seal has one audit event with the correct actor');

select set_config('request.jwt.claims', '{"sub":"a7100000-0000-4000-8000-000000000002"}', true);
select is((select count(*)::int from public.audit_log
 where company_id = current_setting('test.audit_company')::uuid), 0, 'An unrelated user sees none of the audit events');

select * from finish();
rollback;
