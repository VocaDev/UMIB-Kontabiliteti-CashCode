-- Kontix #52, migration 1: database roles, profiles, companies and memberships.
-- The tables are described in notes/database.md. The RLS pattern is in notes/architecture.md, section 11.
-- New tables are private in this project: every table below says exactly who may do what.

-- Database roles. No passwords here: kontix_worker gets one in the Supabase dashboard
-- when the Python service starts, and it never goes into the repo.
do $$
begin
  if not exists (select from pg_roles where rolname = 'ledger_owner') then
    create role ledger_owner nologin;   -- owns the ledger functions, the only writer of the journal
  end if;
  if not exists (select from pg_roles where rolname = 'kontix_worker') then
    create role kontix_worker nologin;  -- the Python service: drafts only, no ledger rights
  end if;
end
$$;

grant usage on schema public to ledger_owner, kontix_worker;

-- ---------------------------------------------------------------------------
-- profiles: one row per signed-in user, same id as auth.users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text not null default '',
  account_type      text not null check (account_type in ('accountant', 'business')),
  accountant_view   boolean not null default false,
  is_platform_admin boolean not null default false,
  locale            text not null default 'sq' check (locale in ('sq', 'en')),
  created_at        timestamptz not null default now()
);

comment on column public.profiles.account_type is
  'Chosen at sign-up: accountant (freelance screens) or business (own-business screens). Decides the screens, not the rights.';
comment on column public.profiles.is_platform_admin is
  'Set only by the Kontix team in the database. Users can never set it on themselves.';

-- ---------------------------------------------------------------------------
-- companies
-- ---------------------------------------------------------------------------
create table public.companies (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (btrim(name) <> ''),
  nui            text,
  business_kind  text,
  vat_registered boolean not null default false,
  vat_number     text,
  tax_regime     text,  -- free text until the professor answers spec section 12
  color          text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  check (vat_registered or vat_number is null)
);

-- The NUI is not unique across the platform: if it were, whoever typed a real company's NUI first
-- would block everyone else from adding that company. The index is only for search.
create index companies_nui_idx on public.companies (nui);

-- ---------------------------------------------------------------------------
-- company_members: which user can access which company, with what role
-- ---------------------------------------------------------------------------
create table public.company_members (
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('admin', 'accountant', 'owner')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create index company_members_user_id_idx on public.company_members (user_id);

-- ---------------------------------------------------------------------------
-- The two functions every policy uses. SECURITY DEFINER, so they read
-- company_members and profiles without going through RLS again (no recursion).
-- ---------------------------------------------------------------------------
create function public.company_role(p_company_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.company_members m
  where m.company_id = p_company_id
    and m.user_id = auth.uid();
$$;

comment on function public.company_role(uuid) is
  'The signed-in user''s role in a company (admin, accountant, owner), or null. Used by every RLS policy and ledger function.';

create function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_platform_admin from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

comment on function public.is_platform_admin() is
  'True for the Kontix team. Appears only in the policies of profiles, companies and company_members, never on the books.';

revoke all on function public.company_role(uuid) from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.company_role(uuid) to authenticated, ledger_owner;
grant execute on function public.is_platform_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Rights and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.companies enable row level security;
alter table public.company_members enable row level security;

revoke all on public.profiles, public.companies, public.company_members from anon, authenticated;

-- profiles: a user creates and edits only his own row, and never is_platform_admin
grant select on public.profiles to authenticated;
grant insert (id, full_name, account_type, locale) on public.profiles to authenticated;
grant update (full_name, account_type, accountant_view, locale) on public.profiles to authenticated;

create policy "read own profile, people in the same companies, or as platform admin"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.is_platform_admin()
    or exists (
      select 1
      from public.company_members mine
      join public.company_members theirs on theirs.company_id = mine.company_id
      where mine.user_id = auth.uid()
        and theirs.user_id = profiles.id
    )
  );

create policy "create own profile"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());

create policy "edit own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- companies: members read them; only the company admin changes the settings.
-- Creating a company goes through create_company() (next issue), which also makes the caller admin.
grant select on public.companies to authenticated;
grant update (name, nui, business_kind, vat_registered, vat_number, tax_regime, color)
  on public.companies to authenticated;

create policy "read own companies, or as platform admin"
  on public.companies for select to authenticated
  using (public.company_role(id) is not null or public.is_platform_admin());

create policy "company settings as admin"
  on public.companies for update to authenticated
  using (public.company_role(id) = 'admin')
  with check (public.company_role(id) = 'admin');

-- company_members: members see who else is in the company.
-- Adding members goes through invite_user() and accept_invitation() (next issue).
grant select on public.company_members to authenticated;

create policy "read members of own companies, or as platform admin"
  on public.company_members for select to authenticated
  using (public.company_role(company_id) is not null or public.is_platform_admin());
