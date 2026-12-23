-- Kontix #80: create_company makes a working company in one call (the company, the caller as admin,
-- the chain head, 12 open months, the chart, the categories and the posting accounts), and the new
-- tables keep every company apart.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

-- Fixture, as the migration owner. A and B are two users who don't share any company.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix'),
  ('44444444-4444-4444-4444-444444444444', 'k@test.kontix');

-- ---------------------------------------------------------------------------
-- Who may call it
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.create_company(text, text, text, boolean, text, int)', 'execute'),
  'anon can''t call create_company');
select ok(has_function_privilege('authenticated', 'public.create_company(text, text, text, boolean, text, int)', 'execute'),
  'A signed-in user can call create_company');

set local role authenticated;
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select public.create_company('Pa përdorues')$$,
  'P0001', 'KX006', 'Without a signed-in user there is no company');

-- ---------------------------------------------------------------------------
-- A creates a company
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok(
  $$select set_config('test.furra',
      public.create_company('  Furra Dardania ', ' 811234567 ', 'bakery', true, '330123456', 2027)::text, true)$$,
  'A creates a company');

select is((select name || '|' || nui || '|' || business_kind || '|' || vat_number from public.companies
           where id = current_setting('test.furra')::uuid),
  'Furra Dardania|811234567|bakery|330123456', 'The company keeps the trimmed name, NUI, kind and VAT number');
select is((select created_by from public.companies where id = current_setting('test.furra')::uuid),
  '11111111-1111-1111-1111-111111111111'::uuid, 'The company remembers who created it');
select is(public.company_role(current_setting('test.furra')::uuid), 'admin', 'The caller is the admin of the new company');

select is((select count(*)::int from public.periods where company_id = current_setting('test.furra')::uuid), 24,
  'The company has 24 periods: the chosen year and the year after (#154)');
select is((select string_agg(month::text, ',' order by month) from public.periods
           where company_id = current_setting('test.furra')::uuid and year = 2027 and status = 'open'),
  '1,2,3,4,5,6,7,8,9,10,11,12', 'The 12 periods of the chosen year are open');
select is((select string_agg(month::text, ',' order by month) from public.periods
           where company_id = current_setting('test.furra')::uuid and year = 2028 and status = 'open'),
  '1,2,3,4,5,6,7,8,9,10,11,12', 'The 12 periods of the year after are open too');

select is((select count(*)::int from public.accounts where company_id = current_setting('test.furra')::uuid), 47,
  'The company has the 47 accounts of the chart');
select is(
  (select count(*)::int from public.account_templates t
   full join (select * from public.accounts where company_id = current_setting('test.furra')::uuid) a
     on a.code = t.code and a.name_sq = t.name_sq and a.name_en = t.name_en and a.type = t.type
   where a.id is null or t.code is null),
  0, 'The accounts are exactly the chart template: code, names and type');
select is((select name_sq from public.accounts where company_id = current_setting('test.furra')::uuid and code = '6820'),
  'Shërbimet e kontabilitetit dhe profesionale', 'The Albanian letters arrive whole');

select is((select count(*)::int from public.categories where company_id = current_setting('test.furra')::uuid),
  (select count(*)::int from public.category_templates), 'The company has every category of the template');
select is(
  (select count(*)::int from public.categories c
   join public.accounts a on a.id = c.account_id
   join public.category_templates t on t.direction = c.direction and t.label_sq = c.label_sq
   left join public.vat_codes v on v.id = c.default_vat_code_id
   where c.company_id = current_setting('test.furra')::uuid
     and a.code = t.account_code and v.code is not distinct from t.default_vat_code),
  (select count(*)::int from public.category_templates),
  'Each category posts to the account and VAT code of its template');
select is((select a.code || ' ' || v.code from public.categories c
           join public.accounts a on a.id = c.account_id
           join public.vat_codes v on v.id = c.default_vat_code_id
           where c.company_id = current_setting('test.furra')::uuid and c.label_sq = 'Qiraja'),
  '6020 in_18', 'Rent posts to 6020 with input VAT 18%');

select is(
  (select string_agg(p.purpose || '=' || a.code, ',' order by p.purpose) from public.posting_accounts p
   join public.accounts a on a.id = p.account_id where p.company_id = current_setting('test.furra')::uuid),
  'bank=2610,cash=2650,current_year_result=3500,payables=4010,receivables=2410,retained_earnings=3400,vat_input=4710,vat_output=4720',
  'The 8 posting accounts point to the right accounts');

select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.furra')::uuid), 0,
  'create_company writes nothing in the journal');
select is((select count(*)::int from public.audit_log
           where company_id = current_setting('test.furra')::uuid and action = 'create_company'
             and user_id = '11111111-1111-1111-1111-111111111111'),
  1, 'The creation is in the audit log');

-- The new company works with the ledger straight away: A posts a sale into it.
select lives_ok($$
  select public.post_entry(current_setting('test.furra')::uuid, '2027-01-15', 'Shitje e parë',
    jsonb_build_array(
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.furra')::uuid and purpose = 'bank'), 'debit', '50.00'),
      jsonb_build_object('account_id', (select account_id from public.categories
        where company_id = current_setting('test.furra')::uuid and label_sq = 'Shitje produktesh'), 'credit', '50.00')),
    'manual')$$,
  'A posts the first entry into the new company');
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of the new company is whole');

-- Without a year, the periods are of the current year. Empty NUI and VAT number become null.
select lives_ok(
  $$select set_config('test.second', public.create_company('Market Fusha', '', null, false, ' ')::text, true)$$,
  'A creates a second company without a year');
select is((select min(year) || '-' || max(year) from public.periods where company_id = current_setting('test.second')::uuid),
  extract(year from current_date)::int || '-' || extract(year from current_date)::int + 1,
  'Without a year, the periods are the months of the current year and the next');
-- The case of #154: a company made today posts on 4 January of next year.
select lives_ok($$
  select public.post_entry(current_setting('test.second')::uuid,
    make_date(extract(year from current_date)::int + 1, 1, 4), 'Shitje në janar',
    jsonb_build_array(
      jsonb_build_object('account_id', (select account_id from public.posting_accounts
        where company_id = current_setting('test.second')::uuid and purpose = 'cash'), 'debit', '20.00'),
      jsonb_build_object('account_id', (select account_id from public.categories
        where company_id = current_setting('test.second')::uuid and label_sq = 'Shërbime'), 'credit', '20.00')),
    'manual')$$,
  'A new company posts on 4 January of next year');
select is((select coalesce(nui, 'null') || ' ' || coalesce(vat_number, 'null') from public.companies
           where id = current_setting('test.second')::uuid),
  'null null', 'An empty NUI and VAT number are stored as null');

select throws_ok($$select public.create_company('   ')$$, '23514', null, 'A company needs a name');
select throws_ok($$select public.create_company('Pa TVSH', null, null, false, '330999999')$$,
  '23514', null, 'A VAT number needs a VAT-registered company');

-- ---------------------------------------------------------------------------
-- Roles in the company: an accountant edits categories, the owner (CEO) only reads
-- ---------------------------------------------------------------------------
reset role;
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner'),
  (current_setting('test.furra')::uuid, '44444444-4444-4444-4444-444444444444', 'accountant');
set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444"}', true);
select lives_ok($$
  insert into public.categories (company_id, direction, label_sq, account_id)
  select company_id, 'in', 'Mirëmbajtja', account_id from public.categories
  where company_id = current_setting('test.furra')::uuid and label_sq = 'Shpenzime të tjera'$$,
  'The accountant adds a category');
select lives_ok($$update public.categories set is_active = false
  where company_id = current_setting('test.furra')::uuid and label_sq = 'Reklamat'$$,
  'The accountant switches a category off');
select is((select count(*)::int from public.posting_accounts where company_id = current_setting('test.furra')::uuid), 8,
  'The accountant reads the posting accounts');
update public.posting_accounts
  set account_id = (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2650')
  where company_id = current_setting('test.furra')::uuid and purpose = 'bank';
select is((select a.code from public.posting_accounts p join public.accounts a on a.id = p.account_id
           where p.company_id = current_setting('test.furra')::uuid and p.purpose = 'bank'),
  '2610', 'The accountant can''t change the posting accounts: RLS hides the row from the update');
select throws_ok($$delete from public.categories where company_id = current_setting('test.furra')::uuid$$,
  '42501', null, 'Nobody deletes a category; it is switched off');

select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$
  insert into public.categories (company_id, direction, label_sq, account_id)
  select company_id, 'in', 'Nga pronari', account_id from public.categories
  where company_id = current_setting('test.furra')::uuid limit 1$$,
  '42501', null, 'The owner (CEO) can''t add a category');

-- ---------------------------------------------------------------------------
-- The admin changes a posting account, only to an account of the same company
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok($$update public.posting_accounts
  set account_id = (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = '2650')
  where company_id = current_setting('test.furra')::uuid and purpose = 'bank'$$,
  'The admin changes the bank posting account');
select is((select a.code from public.posting_accounts p join public.accounts a on a.id = p.account_id
           where p.company_id = current_setting('test.furra')::uuid and p.purpose = 'bank'),
  '2650', 'The bank posting account is now 2650');
select throws_ok($$update public.posting_accounts
  set account_id = (select id from public.accounts where company_id = current_setting('test.second')::uuid and code = '2610')
  where company_id = current_setting('test.furra')::uuid and purpose = 'bank'$$,
  '23503', null, 'A posting account can''t use an account of another company');
select throws_ok($$insert into public.account_templates (code, name_sq, name_en, type) values ('9999', 'X', 'X', 'asset')$$,
  '42501', null, 'Nobody changes the templates from the app');

-- ---------------------------------------------------------------------------
-- B creates a company and sees nothing of A's
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select lives_ok($$select set_config('test.b', public.create_company('Auto Servis B')::text, true)$$,
  'B creates a company');
select is((select count(*)::int from public.categories where company_id <> current_setting('test.b')::uuid), 0,
  'B sees only the categories of B''s company');
select is((select count(*)::int from public.posting_accounts where company_id <> current_setting('test.b')::uuid), 0,
  'B sees only the posting accounts of B''s company');
select is((select count(*)::int from public.companies where id = current_setting('test.furra')::uuid), 0,
  'B doesn''t see A''s company');
select ok((select count(*) from public.category_templates) > 0, 'Everyone signed in reads the templates');

-- ---------------------------------------------------------------------------
-- The AI worker reads categories to make drafts, and writes none
-- ---------------------------------------------------------------------------
reset role;
select is((select last_seq || ' ' || last_hash from public.chain_heads where company_id = current_setting('test.b')::uuid),
  '0 ' || repeat('0', 64), 'The chain head of a new company starts at 0 with 64 zeros');
select ok(has_table_privilege('kontix_worker', 'public.categories', 'select')
  and not has_table_privilege('kontix_worker', 'public.categories', 'insert')
  and not has_table_privilege('kontix_worker', 'public.posting_accounts', 'update'),
  'The AI worker reads categories and writes neither categories nor posting accounts');

select * from finish();
rollback;
