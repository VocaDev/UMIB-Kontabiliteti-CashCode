-- Kontix #106: the two demo companies and the roles of the six demo accounts.
-- The accounts are made by hand in the Supabase dashboard (Creds.md), so this migration finds them by
-- email and never holds a user id. A user that doesn't exist is skipped. On a fresh database (local,
-- CI) none of them exist, so it does nothing there and seed.sql makes the local demo data instead.
--
-- The companies are made here, not in a separate script: the memberships need them, and one
-- migration keeps both in one transaction, in the migration history, and safe to run again.
-- The logic is a function so the pgTAP test can run the same code with test users.
-- A re-run puts the listed roles back: a role changed by hand returns to the one below.

create function public.setup_demo_accounts()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_claims  text := current_setting('request.jwt.claims', true);
  v_creator uuid;
  v_company uuid;
  c         record;
begin
  -- create_company makes its caller admin, so it runs as Genti, or Arianiti if Genti doesn't exist.
  select u.id into v_creator
  from auth.users u
  where lower(u.email) in ('gentian@kontix.com', 'arianit@kontix.com')
  order by lower(u.email) = 'gentian@kontix.com' desc
  limit 1;

  -- The names and NUIs are those of seed.sql, so the demo month (October 2026) fits these companies.
  for c in
    select * from (values ('Arberia Tech Sh.p.k.', '300123456'),
                          ('Dardania Logistics Sh.p.k.', '300654321')) as d (name, nui)
  loop
    -- NUIs are not unique, so a company is reused only if a demo account (or the local seed's demo
    -- user) made it. A stranger's company with the same name and NUI is left alone.
    select co.id into v_company
    from public.companies co
    join auth.users u on u.id = co.created_by
    where co.name = c.name and co.nui = c.nui
      and lower(u.email) in ('gentian@kontix.com', 'arianit@kontix.com', 'albert@kontix.com',
                             'albatrit@kontix.com', 'edonik@kontix.com', 'leart@kontix.com', 'demo@kontix.test')
    order by co.created_at
    limit 1;

    if v_company is null and v_creator is not null then
      perform set_config('request.jwt.claims', jsonb_build_object('sub', v_creator)::text, true);
      v_company := public.create_company(c.name, c.nui, null, true, null, 2026);
    end if;

    if v_company is not null then
      insert into public.company_members (company_id, user_id, role)
      select v_company, u.id, r.role
      from (values ('gentian@kontix.com',  'admin'),
                   ('arianit@kontix.com',  'admin'),
                   ('albert@kontix.com',   'accountant'),
                   ('albatrit@kontix.com', 'accountant'),
                   ('edonik@kontix.com',   'owner'),
                   ('leart@kontix.com',    'owner')) as r (email, role)
      join auth.users u on lower(u.email) = r.email
      on conflict (company_id, user_id) do update set role = excluded.role;
    end if;
  end loop;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  update public.profiles p
  set is_platform_admin = true
  from auth.users u
  where u.id = p.id and lower(u.email) = 'gentian@kontix.com' and not p.is_platform_admin;

  -- The mode of Creds.md: freelance accountants get the accountant screens, the others own business.
  update public.profiles p
  set account_type = case when lower(u.email) in ('arianit@kontix.com', 'albert@kontix.com', 'albatrit@kontix.com')
                          then 'accountant' else 'business' end
  from auth.users u
  where u.id = p.id
    and lower(u.email) in ('gentian@kontix.com', 'arianit@kontix.com', 'albert@kontix.com',
                           'albatrit@kontix.com', 'edonik@kontix.com', 'leart@kontix.com');
end;
$$;

comment on function public.setup_demo_accounts() is
  'Kontix #106: makes the two demo companies and gives the six demo accounts (found by email) their roles and modes. Safe to run again. Only the database owner runs it.';

revoke all on function public.setup_demo_accounts() from public, anon, authenticated, service_role;

select public.setup_demo_accounts();
