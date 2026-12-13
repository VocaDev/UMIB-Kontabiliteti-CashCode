-- Kontix #80: every new user gets a profiles row, with safe defaults, from the trigger on auth.users.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- A test account made by hand in the dashboard: an email and nothing else.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'arta@test.kontix');

select is((select count(*)::int from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  1, 'A user made by hand gets a profile');
select is((select full_name from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'arta', 'Without a name, the name is the part of the email before the @');
select is((select account_type from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'business', 'Without metadata, the account type is business (own business)');
select is((select locale from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'sq', 'Without metadata, the language is Albanian');
select is((select is_platform_admin from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  false, 'A new user is never a platform admin');

-- The real sign-up (#66) passes the user's choices in the metadata.
insert into auth.users (id, email, raw_user_meta_data) values
  ('22222222-2222-2222-2222-222222222222', 'blerta@test.kontix',
   '{"full_name": "Blerta Krasniqi", "account_type": "accountant", "locale": "en"}');

select is(
  (select full_name || ' ' || account_type || ' ' || locale from public.profiles
   where id = '22222222-2222-2222-2222-222222222222'),
  'Blerta Krasniqi accountant en', 'The name, account type and language come from the metadata');

-- The user writes his own metadata, so nothing outside the allowed values is taken from it.
insert into auth.users (id, email, raw_user_meta_data) values
  ('33333333-3333-3333-3333-333333333333', 'ora@test.kontix',
   '{"account_type": "admin", "locale": "de", "is_platform_admin": true}');

select is((select account_type from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
  'business', 'An unknown account type falls back to business');
select is((select locale from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
  'sq', 'An unknown language falls back to Albanian');
select is((select is_platform_admin from public.profiles where id = '33333333-3333-3333-3333-333333333333'),
  false, 'Metadata can never make a user platform admin');

-- Signed in, a user sees his profile but can't call the functions behind the trigger.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

select is((select count(*)::int from public.profiles), 1, 'A signed-in user sees his own profile only');
select throws_ok(
  $$select public.create_profile('44444444-4444-4444-4444-444444444444', 'x@test.kontix', '{}')$$,
  '42501', null, 'A user can''t call create_profile');
select throws_ok(
  $$select public.handle_new_user()$$,
  '42501', null, 'A user can''t call the trigger function');

reset role;
select * from finish();
rollback;
