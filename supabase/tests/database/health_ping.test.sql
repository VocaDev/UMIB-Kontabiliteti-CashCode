-- Kontix #250: the uptime check's database ping. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

select ok(has_function_privilege('anon', 'public.health_ping()', 'execute'), 'anon may run the health ping');
select ok(has_function_privilege('authenticated', 'public.health_ping()', 'execute'), 'a signed-in user may run it too');

set local role anon;
select is(public.health_ping(), 1, 'it answers 1 for an anonymous caller');
-- The reason the ping exists: anon cannot read the tables the old check used.
select throws_ok('select id from public.companies limit 1', '42501', null, 'anon cannot read companies');
reset role;

select * from finish();
rollback;
