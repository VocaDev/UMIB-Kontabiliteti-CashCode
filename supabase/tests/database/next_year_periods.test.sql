-- Kontix #154: next year's months. open_next_year lets a company's admin open them, once.
-- create_company already opens them (companies.test.sql); the migration adds them to old companies.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'accountant@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'owner@test.kontix'),
  ('44444444-4444-4444-4444-444444444444', 'stranger@test.kontix');

select ok(not has_function_privilege('anon', 'public.open_next_year(uuid)', 'execute'), 'anon can''t call open_next_year');
select ok(has_function_privilege('authenticated', 'public.open_next_year(uuid)', 'execute'),
  'A signed-in user can call open_next_year');
select is((select count(*)::int from public.companies c
           where (select count(*) from public.periods p
                  where p.company_id = c.id and p.year = extract(year from current_date)::int + 1) <> 12),
  0, 'Every company in the database has the 12 months of next year');

-- An older company: made for last year, so it has last year and this year, and no next year.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.old',
  public.create_company('Kompania e vjetër', null, null, false, null, extract(year from current_date)::int - 1)::text, true);
reset role;
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.old')::uuid, '22222222-2222-2222-2222-222222222222', 'accountant'),
  (current_setting('test.old')::uuid, '33333333-3333-3333-3333-333333333333', 'owner');
set local role authenticated;

select set_config('request.jwt.claims', '{}', true);
select throws_ok($$select public.open_next_year(current_setting('test.old')::uuid)$$, 'P0001', 'KX006',
  'Without a signed-in user nothing opens');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.open_next_year(current_setting('test.old')::uuid)$$, 'P0001', 'KX006',
  'The accountant can''t open a year: it is a company setting');
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$select public.open_next_year(current_setting('test.old')::uuid)$$, 'P0001', 'KX006',
  'The owner (CEO) can''t open a year');
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444"}', true);
select throws_ok($$select public.open_next_year(current_setting('test.old')::uuid)$$, 'P0001', 'KX006',
  'A stranger can''t open a year in someone else''s company');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select is(public.open_next_year(current_setting('test.old')::uuid), 12, 'The admin opens the 12 months of next year');
select is((select string_agg(month::text, ',' order by month) from public.periods
           where company_id = current_setting('test.old')::uuid
             and year = extract(year from current_date)::int + 1 and status = 'open'),
  '1,2,3,4,5,6,7,8,9,10,11,12', 'They are the open months of next year');
select is(public.open_next_year(current_setting('test.old')::uuid), 0, 'A second call adds nothing');
select is((select count(*)::int from public.periods where company_id = current_setting('test.old')::uuid), 36,
  'Last year, this year and next year: 36 months, none twice');
select is((select count(*)::int from public.audit_log
           where company_id = current_setting('test.old')::uuid and action = 'open_year'
             and user_id = '11111111-1111-1111-1111-111111111111'),
  1, 'Opening the year is in the audit log once');

-- A company made today already has next year: nothing to add.
select set_config('test.new', public.create_company('Kompania e re')::text, true);
select is(public.open_next_year(current_setting('test.new')::uuid), 0, 'A new company already has next year');

select * from finish();
rollback;
