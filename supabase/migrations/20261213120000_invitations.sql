-- Kontix #227: invitations. A company gets a second person: the admin invites an accountant or an owner,
-- an accountant invites the owner of his client, and the invited person accepts by link.
--
-- The link carries a random token. Only its sha256 is stored, so the table never holds a working link.
-- Nobody reads or writes the table directly; everything goes through the functions below, each
-- SECURITY DEFINER with search_path = '' and owned by the migration owner, like create_company.
--
-- Errors: KX006 not allowed (role, company, someone else's invitation, a wrong email);
-- KX010 already done (a member already, an invitation no longer open); KX018 the link isn't valid
-- (unknown, expired, used or revoked); KX019 the company has 20 open invitations; 22023 a bad email.

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  email       text not null check (email = lower(btrim(email)) and length(email) <= 254
                                   and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  role        text not null check (role in ('owner', 'accountant')),
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by  uuid,  -- no foreign key, like audit_log: the history outlives a deleted user
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at  timestamptz,
  revoked_by  uuid,
  check (accepted_at is null or revoked_at is null)
);

-- One open invitation per company and email: a new one replaces the old.
create unique index invitations_open_email_idx on public.invitations (company_id, email)
  where accepted_at is null and revoked_at is null;
create index invitations_company_idx on public.invitations (company_id, created_at desc);

alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- invite_user(company, email, role): returns the link's token, once. The admin invites an owner or an
-- accountant; an accountant invites an owner; nobody invites an admin. An open invitation for the same
-- email is revoked and replaced, but an accountant replaces only his own: the admin's one, or another
-- accountant's, stays as it was sent (KX006). At most 20 open invitations per company.
-- ---------------------------------------------------------------------------
create function public.invite_user(p_company_id uuid, p_email text, p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_role  text := public.company_role(p_company_id);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id    uuid;
begin
  if v_user is null or v_role is null or p_role is null
     or not ((v_role = 'admin' and p_role in ('owner', 'accountant')) or (v_role = 'accountant' and p_role = 'owner')) then
    raise exception 'KX006';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if exists (select 1 from public.company_members m join auth.users u on u.id = m.user_id
             where m.company_id = p_company_id and lower(u.email) = v_email) then
    raise exception 'KX010';
  end if;

  -- One at a time per company, so the count below can't be passed by two invitations at once.
  perform 1 from public.companies c where c.id = p_company_id for update;
  if v_role <> 'admin' and exists (
       select 1 from public.invitations i
       where i.company_id = p_company_id and i.email = v_email and i.accepted_at is null and i.revoked_at is null
         and i.expires_at > now() and i.invited_by is distinct from v_user) then
    raise exception 'KX006';
  end if;
  update public.invitations set revoked_at = now(), revoked_by = v_user
  where company_id = p_company_id and email = v_email and accepted_at is null and revoked_at is null;
  if (select count(*) from public.invitations i
      where i.company_id = p_company_id and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) >= 20 then
    raise exception 'KX019';
  end if;

  insert into public.invitations (company_id, email, role, token_hash, invited_by)
  values (p_company_id, v_email, p_role, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_user)
  returning id into v_id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_company_id, v_user, 'user', 'invite', 'invitations', v_id, jsonb_build_object('email', v_email, 'role', p_role));
  return v_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- accept_invitation(token): for the signed-in user whose confirmed email is the invited one. Single use;
-- adds exactly one membership. Returns the company id.
-- ---------------------------------------------------------------------------
create function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_inv  public.invitations;
begin
  if v_user is null then
    raise exception 'KX006';
  end if;
  select * into v_inv from public.invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  for update;
  if v_inv.id is null or v_inv.accepted_at is not null or v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'KX018';
  end if;
  if not exists (select 1 from auth.users u
                 where u.id = v_user and lower(u.email) = v_inv.email and u.email_confirmed_at is not null) then
    raise exception 'KX006';
  end if;
  if exists (select 1 from public.company_members m where m.company_id = v_inv.company_id and m.user_id = v_user) then
    raise exception 'KX010';
  end if;

  insert into public.company_members (company_id, user_id, role) values (v_inv.company_id, v_user, v_inv.role);
  update public.invitations set accepted_at = now(), accepted_by = v_user where id = v_inv.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_inv.company_id, v_user, 'user', 'accept', 'invitations', v_inv.id, jsonb_build_object('role', v_inv.role));
  return v_inv.company_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- revoke_invitation(id): the admin, or the accountant who sent it, takes back an open invitation.
-- ---------------------------------------------------------------------------
create function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_inv  public.invitations;
  v_role text;
begin
  select * into v_inv from public.invitations i where i.id = p_invitation_id for update;
  v_role := public.company_role(v_inv.company_id);
  -- A non-member has a NULL role, and "not (NULL)" is NULL: test it first, as invite_user does.
  if v_inv.id is null or v_user is null or v_role is null
     or not (v_role = 'admin' or (v_role = 'accountant' and v_inv.invited_by = v_user)) then
    raise exception 'KX006';
  end if;
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then
    raise exception 'KX010';
  end if;

  update public.invitations set revoked_at = now(), revoked_by = v_user where id = v_inv.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_inv.company_id, v_user, 'user', 'revoke', 'invitations', v_inv.id, jsonb_build_object('email', v_inv.email));
end;
$$;

-- ---------------------------------------------------------------------------
-- list_invitations(company): for the admin and the accountant, newest first, never the token.
-- status: open, expired, accepted or revoked. can_revoke: what revoke_invitation would answer, so the
-- screen shows "Revoke" only where it works.
-- ---------------------------------------------------------------------------
create function public.list_invitations(p_company_id uuid)
returns table (id uuid, email text, role text, status text, invited_by_name text, created_at timestamptz, expires_at timestamptz, can_revoke boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(public.company_role(p_company_id), '');
begin
  if v_role not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  return query
  select i.id, i.email, i.role,
         case when i.accepted_at is not null then 'accepted' when i.revoked_at is not null then 'revoked'
              when i.expires_at <= now() then 'expired' else 'open' end,
         p.full_name, i.created_at, i.expires_at,
         i.accepted_at is null and i.revoked_at is null and (v_role = 'admin' or i.invited_by = auth.uid())
  from public.invitations i left join public.profiles p on p.id = i.invited_by
  where i.company_id = p_company_id
  order by i.created_at desc, i.id
  limit 100;
end;
$$;

-- ---------------------------------------------------------------------------
-- list_members(company): every member sees who else is in the company: name, email, role, since.
-- ---------------------------------------------------------------------------
create function public.list_members(p_company_id uuid)
returns table (user_id uuid, name text, email text, role text, since timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;
  return query
  select m.user_id, coalesce(p.full_name, ''), u.email::text, m.role, m.created_at
  from public.company_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.company_id = p_company_id
  order by m.created_at, m.user_id;
end;
$$;

revoke all on function public.invite_user(uuid, text, text), public.accept_invitation(text),
  public.revoke_invitation(uuid), public.list_invitations(uuid), public.list_members(uuid)
  from public, anon, service_role;
grant execute on function public.invite_user(uuid, text, text), public.accept_invitation(text),
  public.revoke_invitation(uuid), public.list_invitations(uuid), public.list_members(uuid)
  to authenticated;
