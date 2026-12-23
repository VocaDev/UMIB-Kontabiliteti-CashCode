-- Kontix #52: posted entries, posted invoices and the audit log never change,
-- and the rules for every table hold (money is never a float, company_id and RLS everywhere).
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Fixture, as the migration owner: the most privileged role the app ever uses.
insert into public.companies (id, name) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Furra Dardania'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Market Fusha');

do $$
declare
  c uuid; v_bank uuid; v_rev uuid; v_period uuid; v_partner uuid; v_entry uuid; v_invoice uuid;
begin
  -- Only the test's own companies: the local database may also hold the demo companies of seed.sql.
  for c in select id from public.companies where id in ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') loop
    insert into public.accounts (company_id, code, name_sq, type) values (c, '2610', 'Banka', 'asset') returning id into v_bank;
    insert into public.accounts (company_id, code, name_sq, type) values (c, '7010', 'Shitja', 'revenue') returning id into v_rev;
    insert into public.accounts (company_id, code, name_sq, type) values (c, '6020', 'Qiraja', 'expense');
    insert into public.periods (company_id, year, month) values (c, 2026, 10) returning id into v_period;
    insert into public.partners (company_id, name) values (c, 'Hotel Bjeshka') returning id into v_partner;
    insert into public.journal_entries (company_id, period_id, seq, entry_no, entry_date, description, source, prev_hash, hash)
      values (c, v_period, 1, 'SH-2026-0001', '2026-10-20', 'Shitje', 'invoice', repeat('0', 64), repeat('a', 64))
      returning id into v_entry;
    insert into public.journal_lines (entry_id, company_id, line_no, account_id, debit, credit) values
      (v_entry, c, 1, v_bank, 100, 0),
      (v_entry, c, 2, v_rev, 0, 100);
    insert into public.invoices (company_id, kind, partner_id, number, issue_date, net_total, gross_total)
      values (c, 'sales', v_partner, 'draft-1', '2026-10-20', 100, 100) returning id into v_invoice;
    insert into public.invoice_lines (invoice_id, company_id, line_no, description, unit_price, account_id, net)
      values (v_invoice, c, 1, 'Bukë', 100, v_rev, 100);
    update public.invoices set number = 'SH-2026-0001', status = 'posted', entry_id = v_entry where id = v_invoice;
    insert into public.audit_log (company_id, actor, action) values (c, 'system', 'post');
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- The journal is append-only (KX011), for every role
-- ---------------------------------------------------------------------------
select throws_ok($$update public.journal_entries set description = 'Changed'$$,
  'P0001', 'KX011', 'A posted entry can''t be updated');
select throws_ok($$delete from public.journal_entries$$,
  'P0001', 'KX011', 'A posted entry can''t be deleted');
select throws_ok($$update public.journal_lines set debit = debit + 1 where debit > 0$$,
  'P0001', 'KX011', 'A posted amount can''t be changed');
select throws_ok($$delete from public.journal_lines$$,
  'P0001', 'KX011', 'A posted line can''t be deleted');
select throws_ok($$truncate public.journal_lines$$,
  'P0001', 'KX011', 'The journal can''t be emptied with truncate');
select throws_ok($$update public.audit_log set action = 'nothing'$$,
  'P0001', 'KX011', 'The audit log can''t be changed');
select throws_ok($$delete from public.audit_log$$,
  'P0001', 'KX011', 'The audit log can''t be deleted');

-- ---------------------------------------------------------------------------
-- Account codes are part of the hash (KX012). Posted invoices never change (KX010).
-- ---------------------------------------------------------------------------
select throws_ok($$update public.accounts set code = '2611' where code = '2610'$$,
  'P0001', 'KX012', 'The code of an account with posted lines can''t change');
select lives_ok($$update public.accounts set code = '6021' where code = '6020'$$,
  'The code of an unused account can change');
select throws_ok($$update public.invoices set net_total = 50, gross_total = 50$$,
  'P0001', 'KX010', 'A posted invoice can''t be changed');
select throws_ok($$delete from public.invoices$$,
  'P0001', 'KX010', 'A posted invoice can''t be deleted');
select throws_ok(
  $$insert into public.invoice_lines (invoice_id, company_id, line_no, description, unit_price, net)
    select id, company_id, 2, 'Extra', 5, 5 from public.invoices
    where company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' limit 1$$,
  'P0001', 'KX010', 'A line can''t be added to a posted invoice');

-- ---------------------------------------------------------------------------
-- Double-entry shape of a line, and companies never mix
-- ---------------------------------------------------------------------------
select throws_ok(
  $$insert into public.journal_lines (entry_id, company_id, line_no, account_id, debit, credit)
    select e.id, e.company_id, 3, a.id, 10, 10
    from public.journal_entries e join public.accounts a on a.company_id = e.company_id where e.company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' limit 1$$,
  '23514', null, 'A line can''t have both a debit and a credit');
select throws_ok(
  $$insert into public.journal_lines (entry_id, company_id, line_no, account_id, debit, credit)
    select e.id, e.company_id, 3, a.id, 0, 0
    from public.journal_entries e join public.accounts a on a.company_id = e.company_id where e.company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' limit 1$$,
  '23514', null, 'A line can''t be zero on both sides');
select throws_ok(
  $$insert into public.journal_lines (entry_id, company_id, line_no, account_id, debit)
    select e.id, e.company_id, 3, a.id, 10
    from public.journal_entries e join public.accounts a on a.company_id <> e.company_id where e.company_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' limit 1$$,
  '23503', null, 'A line can''t use an account of another company');

-- ---------------------------------------------------------------------------
-- Rules for every table
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from information_schema.columns
   where table_schema = 'public' and data_type in ('real', 'double precision')),
  0, 'No column in public is a float');
select is(
  (select count(*)::int from information_schema.tables t
   where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     and t.table_name not in ('profiles', 'companies', 'vat_rates', 'vat_codes', 'payroll_rates', 'tax_rates', 'small_business_rates',
                              'account_templates', 'category_templates', 'posting_account_templates')
     and not exists (
       select 1 from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'company_id')),
  0, 'Every business table has company_id');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'Row Level Security is on for every table');

select * from finish();
rollback;
