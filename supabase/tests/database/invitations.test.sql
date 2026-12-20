-- Kontix #227: invitations. invite_user, accept_invitation, revoke_invitation, list_invitations, list_members.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

-- Fixture. A is admin of Furra, C its accountant, O its owner; B is admin of Market. Nora, Pat and Uri
-- have accounts but no company; Uri hasn't confirmed his email.
insert into auth.users (id, email, email_confirmed_at) values
  ('8a000000-0000-0000-0000-00000000000a', 'a@invite.test', now()),
  ('8a000000-0000-0000-0000-00000000000b', 'b@invite.test', now()),
  ('8a000000-0000-0000-0000-00000000000c', 'c@invite.test', now()),
  ('8a000000-0000-0000-0000-00000000000d', 'o@invite.test', now()),
  ('8a000000-0000-0000-0000-00000000000e', 'Nora@Invite.test', now()),
  ('8a000000-0000-0000-0000-00000000000f', 'pat@invite.test', now()),
  ('8a000000-0000-0000-0000-000000000010', 'uri@invite.test', null);
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"8a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '8a000000-0000-0000-0000-00000000000c', 'accountant'),
  (current_setting('test.furra')::uuid, '8a000000-0000-0000-0000-00000000000d', 'owner');

create function pg_temp.as_user(p_letter text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '8a000000-0000-0000-0000-0000000000' || p_letter)::text, true);
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
create function pg_temp.status(p_email text) returns text language sql as $$
  select status from public.list_invitations(current_setting('test.furra')::uuid) where email = p_email order by created_at desc limit 1;
$$;
grant execute on function pg_temp.status(text) to authenticated;

select ok(not has_table_privilege('authenticated', 'public.invitations', 'select')
  and not has_table_privilege('authenticated', 'public.invitations', 'insert')
  and not has_function_privilege('anon', 'public.accept_invitation(text)', 'execute')
  and not has_function_privilege('service_role', 'public.invite_user(uuid, text, text)', 'execute'),
  'Nobody reads or writes invitations directly; anon and service_role call none of the functions');

set local role authenticated;

-- ---- Inviting ----
select pg_temp.as_user('0a');
select set_config('test.nora', public.invite_user(current_setting('test.furra')::uuid, '  NORA@invite.test ', 'accountant'), true);
select ok(current_setting('test.nora') ~ '^[0-9a-f]{64}$', 'The admin invites an accountant and gets the link''s token once');
select is(pg_temp.status('nora@invite.test'), 'open', 'The invitation is open, with the email trimmed and in lower case');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'x@invite.test', 'admin')$$, 'P0001', 'KX006', 'Nobody invites an admin: KX006');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'not an email', 'owner')$$, '22023', null, 'A bad email: 22023');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'O@invite.test', 'owner')$$, 'P0001', 'KX010', 'A member already: KX010');
select pg_temp.as_user('0c');
select lives_ok($$select set_config('test.pat', public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'owner'), true)$$,
  'The accountant invites an owner');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'q@invite.test', 'accountant')$$, 'P0001', 'KX006', 'but not an accountant: KX006');
select pg_temp.as_user('0d');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'q@invite.test', 'owner')$$, 'P0001', 'KX006', 'The owner can''t invite: KX006');
select throws_ok($$select * from public.list_invitations(current_setting('test.furra')::uuid)$$, 'P0001', 'KX006', 'nor list the invitations: KX006');
select is((select string_agg(email || ':' || role, ',' order by email) from public.list_members(current_setting('test.furra')::uuid)),
  'a@invite.test:admin,c@invite.test:accountant,o@invite.test:owner', 'Every member lists the members, with their email and role');

-- ---- Company B ----
select pg_temp.as_user('0b');
select throws_ok($$select * from public.list_invitations(current_setting('test.furra')::uuid)$$, 'P0001', 'KX006', 'B can''t list Furra''s invitations');
select throws_ok($$select * from public.list_members(current_setting('test.furra')::uuid)$$, 'P0001', 'KX006', 'nor its members');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'q@invite.test', 'owner')$$, 'P0001', 'KX006', 'nor invite into Furra');
select throws_ok($$select public.accept_invitation(current_setting('test.nora'))$$, 'P0001', 'KX006', 'nor accept Nora''s invitation: the email isn''t B''s');

-- ---- Accepting ----
select pg_temp.as_user('0e');
select throws_ok($$select public.accept_invitation('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef')$$, 'P0001', 'KX018', 'A wrong token: KX018');
select is(public.accept_invitation(current_setting('test.nora')), current_setting('test.furra')::uuid, 'Nora accepts and gets Furra''s id');
select is((select count(*)::int from public.company_members where user_id = '8a000000-0000-0000-0000-00000000000e'), 1, 'Exactly one membership');
select is(public.company_role(current_setting('test.furra')::uuid), 'accountant', 'with the invited role');
select throws_ok($$select public.accept_invitation(current_setting('test.nora'))$$, 'P0001', 'KX018', 'The link works once: KX018');

select pg_temp.as_user('0a');
select set_config('test.uri', public.invite_user(current_setting('test.furra')::uuid, 'uri@invite.test', 'owner'), true);
select pg_temp.as_user('10');
select throws_ok($$select public.accept_invitation(current_setting('test.uri'))$$, 'P0001', 'KX006', 'An email that isn''t confirmed: KX006');

-- ---- Revoking, replacing, expiring ----
select pg_temp.as_user('0a');
-- A user of another company knows the id of Uri's open invitation (kept here, since B can't list Furra's).
select set_config('test.uri_id', (select id::text from public.list_invitations(current_setting('test.furra')::uuid) where email = 'uri@invite.test'), true);
select pg_temp.as_user('0b');
select throws_ok($$select public.revoke_invitation(current_setting('test.uri_id')::uuid)$$,
  'P0001', 'KX006', 'A user of another company can''t revoke Furra''s invitation: KX006');
select pg_temp.as_user('0a');
select is((select string_agg(split_part(email, '@', 1) || ':' || can_revoke, ',' order by email) from public.list_invitations(current_setting('test.furra')::uuid)),
  'nora:false,pat:true,uri:true', 'The invitation stays open, and the admin can take back every open one');
select throws_ok($$select public.revoke_invitation((select id from public.list_invitations(current_setting('test.furra')::uuid) where email = 'nora@invite.test'))$$,
  'P0001', 'KX010', 'An accepted invitation can''t be revoked: KX010');
select pg_temp.as_user('0c');
select is((select string_agg(split_part(email, '@', 1) || ':' || can_revoke, ',' order by email) from public.list_invitations(current_setting('test.furra')::uuid)),
  'nora:false,pat:true,uri:false', 'can_revoke tells the accountant which ones he can take back: only his own open one');
select throws_ok($$select public.revoke_invitation((select id from public.list_invitations(current_setting('test.furra')::uuid) where email = 'uri@invite.test'))$$,
  'P0001', 'KX006', 'The accountant can''t revoke the admin''s invitation: KX006');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'URI@invite.test', 'owner')$$,
  'P0001', 'KX006', 'nor replace it by inviting the same email: KX006');
select is(pg_temp.status('uri@invite.test'), 'open', 'and the admin''s invitation stays open');
select lives_ok($$select public.revoke_invitation((select id from public.list_invitations(current_setting('test.furra')::uuid) where email = 'pat@invite.test'))$$,
  'but revokes his own');
select is(pg_temp.status('pat@invite.test'), 'revoked', 'It shows as revoked');
select pg_temp.as_user('0f');
select throws_ok($$select public.accept_invitation(current_setting('test.pat'))$$, 'P0001', 'KX018', 'A revoked link: KX018');

select pg_temp.as_user('0a');
select set_config('test.pat2', public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'owner'), true);
select set_config('test.pat3', public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'accountant'), true);
select pg_temp.as_user('0c');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'owner')$$,
  'P0001', 'KX006', 'An accountant can''t turn the admin''s accountant invitation into an owner one: KX006');
select pg_temp.as_user('0a');
select is((select string_agg(role, ',') from public.list_invitations(current_setting('test.furra')::uuid)
           where email = 'pat@invite.test' and status = 'open'), 'accountant', 'and Pat''s open invitation is still for an accountant');
select pg_temp.as_user('0f');
select throws_ok($$select public.accept_invitation(current_setting('test.pat2'))$$, 'P0001', 'KX018', 'A new invitation replaces the open one: the old link is KX018');
reset role;
update public.invitations set expires_at = now() - interval '1 minute' where email = 'pat@invite.test' and revoked_at is null;
set local role authenticated;
select throws_ok($$select public.accept_invitation(current_setting('test.pat3'))$$, 'P0001', 'KX018', 'An expired link: KX018');
select pg_temp.as_user('0a');
select is((select string_agg(status, ',' order by status) from public.list_invitations(current_setting('test.furra')::uuid) where email = 'pat@invite.test'),
  'expired,revoked,revoked', 'Pat''s three invitations: the expired one and the two revoked (by the accountant, and replaced)');

select pg_temp.as_user('0c');
select set_config('test.pat4', public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'owner'), true);
select ok(public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'owner') <> current_setting('test.pat4'),
  'An expired one is no obstacle, and the accountant replaces his own open invitation');
select pg_temp.as_user('0a');
select lives_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'pat@invite.test', 'accountant')$$,
  'The admin replaces the accountant''s invitation');
select lives_ok($$select public.revoke_invitation((select id from public.list_invitations(current_setting('test.furra')::uuid)
  where email = 'pat@invite.test' and status = 'open'))$$, 'and revokes the new one');

-- ---- At most 20 open ----
select lives_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'many' || n || '@invite.test', 'owner') from generate_series(1, 19) n$$,
  '19 more open invitations (20 with Uri''s)');
select throws_ok($$select public.invite_user(current_setting('test.furra')::uuid, 'many20@invite.test', 'owner')$$, 'P0001', 'KX019', 'The 21st: KX019');
select pg_temp.as_user('0b');
select lives_ok($$select public.invite_user(current_setting('test.market')::uuid, 'many20@invite.test', 'owner')$$, 'Another company has its own 20');

-- ---- The token and the audit log ----
reset role;
select is((select count(*)::int from public.invitations
           where token_hash in (current_setting('test.nora'), current_setting('test.pat'), current_setting('test.uri'))), 0,
  'No token is stored as it is');
select is((select token_hash from public.invitations where email = 'nora@invite.test'),
  encode(sha256(convert_to(current_setting('test.nora'), 'UTF8')), 'hex'), 'only its sha256');
select is((select string_agg(action, ',' order by action) from (select distinct action from public.audit_log where entity = 'invitations') a),
  'accept,invite,revoke', 'Invite, accept and revoke each write an audit row');

select * from finish();
rollback;
