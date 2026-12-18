-- Kontix #234: invitation_preview, what the accept page shows before accepting.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- A is admin of Furra. Nora and Pat have confirmed accounts and no company; Uri hasn't confirmed his email.
insert into auth.users (id, email, email_confirmed_at) values
  ('8b000000-0000-0000-0000-00000000000a', 'a@preview.test', now()),
  ('8b000000-0000-0000-0000-00000000000e', 'Nora@Preview.test', now()),
  ('8b000000-0000-0000-0000-00000000000f', 'pat@preview.test', now()),
  ('8b000000-0000-0000-0000-000000000010', 'uri@preview.test', null);
select set_config('request.jwt.claims', '{"sub":"8b000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);

create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_letter = '' then '' else
    json_build_object('sub', '8b000000-0000-0000-0000-0000000000' || p_letter)::text end, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;

select ok(not has_function_privilege('anon', 'public.invitation_preview(text)', 'execute')
  and not has_function_privilege('service_role', 'public.invitation_preview(text)', 'execute')
  and has_function_privilege('authenticated', 'public.invitation_preview(text)', 'execute'),
  'Only signed-in users call invitation_preview');

set local role authenticated;
select set_config('test.nora', public.invite_user(current_setting('test.furra')::uuid, 'nora@preview.test', 'accountant'), true);
select set_config('test.uri', public.invite_user(current_setting('test.furra')::uuid, 'uri@preview.test', 'owner'), true);
select set_config('test.old', public.invite_user(current_setting('test.furra')::uuid, 'pat@preview.test', 'owner'), true);
select set_config('test.pat', public.invite_user(current_setting('test.furra')::uuid, 'pat@preview.test', 'accountant'), true);

select pg_temp.as_user('0e');
select is((select company_name || ':' || role from public.invitation_preview(current_setting('test.nora'))),
  'Furra Dardania:accountant', 'The invited person sees the company and the role (the email matches in any case)');
select throws_ok($$select * from public.invitation_preview(repeat('a', 64))$$, 'P0001', 'KX018', 'An unknown link: KX018');
select throws_ok($$select * from public.invitation_preview(null)$$, 'P0001', 'KX018', 'No token: KX018');
select pg_temp.as_user('0f');
select throws_ok($$select * from public.invitation_preview(current_setting('test.nora'))$$, 'P0001', 'KX006',
  'Another signed-in user, not the invited email: KX006, and no company name');
select throws_ok($$select * from public.invitation_preview(current_setting('test.old'))$$, 'P0001', 'KX018',
  'An invitation replaced by a newer one is no longer valid: KX018');
select lives_ok($$select public.accept_invitation(current_setting('test.pat'))$$, 'Pat accepts his own invitation');
select throws_ok($$select * from public.invitation_preview(current_setting('test.pat'))$$, 'P0001', 'KX018', 'A used link: KX018');
select pg_temp.as_user('10');
select throws_ok($$select * from public.invitation_preview(current_setting('test.uri'))$$, 'P0001', 'KX006',
  'An email that isn''t confirmed: KX006');
select pg_temp.as_user('');
select throws_ok($$select * from public.invitation_preview(current_setting('test.nora'))$$, 'P0001', 'KX006', 'No user: KX006');

reset role;
select is((select count(*)::int from public.invitations i where i.accepted_at is not null), 1, 'Looking changed nothing: only Pat''s own accept is recorded');
update public.invitations set expires_at = now() - interval '1 minute' where email = 'nora@preview.test';
set local role authenticated;
select pg_temp.as_user('0e');
select throws_ok($$select * from public.invitation_preview(current_setting('test.nora'))$$, 'P0001', 'KX018', 'An expired link: KX018');

select * from finish();
rollback;
