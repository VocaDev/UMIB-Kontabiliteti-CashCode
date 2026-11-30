-- #109: use the actual demo seed and read it as a company owner.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values ('10900000-0000-0000-0000-000000000001', 'books-owner@kontix.test');
select set_config('test.business_company', (select id::text from public.companies where nui = '300654321'), true);
select set_config('test.other_company', (select id::text from public.companies where nui = '300123456'), true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.business_company')::uuid, '10900000-0000-0000-0000-000000000001', 'owner');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10900000-0000-0000-0000-000000000001"}', true);

select is((select count(*) from public.company_members where user_id = auth.uid()), 1::bigint,
  'The signed-in owner resolves one membership');
select is((select count(*) from public.journal_entries), 3::bigint, 'The owner sees all three Dardania entries');
select is((select count(*) from public.journal_lines), 8::bigint, 'The owner sees the posted lines');
select is((select count(*) from public.accounts), 45::bigint, 'The owner sees the seeded chart');
select is((select sum(credit - debit) from public.account_balances b join public.accounts a on a.id = b.account_id
           where a.type = 'revenue'), 2000.00::numeric, 'Revenue agrees with the seed');
select is((select sum(debit - credit) from public.account_balances b join public.accounts a on a.id = b.account_id
           where a.type = 'expense'), 800.00::numeric, 'Expenses agree with the seed');
select is((select sum(b.debit - b.credit) from public.account_balances b join public.posting_accounts p on p.account_id = b.account_id
           where p.purpose = 'bank'), 2360.00::numeric, 'The book bank balance agrees with the seed');
select is((select sum(credit - debit) from public.journal_lines where vat_role = 'tax'),
  216.00::numeric, 'Tagged VAT agrees with the seed');
select is((select count(*) from public.invoices), 0::bigint, 'The seed has no posted invoices');
select is((select count(*) from public.bank_lines), 0::bigint, 'The seed has no statement lines');
select is(public.verify_chain(current_setting('test.business_company')::uuid), null::bigint, 'An owner can verify their chain');
select throws_ok(
  $$select public.verify_chain(current_setting('test.other_company')::uuid)$$,
  'P0001', 'KX006', 'An owner cannot verify another company');
select throws_ok(
  $$select public.post_entry(current_setting('test.business_company')::uuid, '2026-10-01', 'Owner attempt', '[]'::jsonb)$$,
  'P0001', 'KX006', 'An owner cannot post');

select * from finish();
rollback;
