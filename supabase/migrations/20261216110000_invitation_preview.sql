-- Kontix #234: what the accept page shows before the person accepts: the company's name and the role.
-- invitation_preview(token) is for the signed-in user whose confirmed email is the invited one, like
-- accept_invitation, so a link in the wrong hands tells nothing about the company.
-- Errors: KX006 no user, or not the invited email; KX018 the link isn't valid (unknown, expired, used or revoked).
-- It changes nothing.

create function public.invitation_preview(p_token text)
returns table (company_name text, role text)
language plpgsql
stable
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
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if v_inv.id is null or v_inv.accepted_at is not null or v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'KX018';
  end if;
  if not exists (select 1 from auth.users u
                 where u.id = v_user and lower(u.email) = v_inv.email and u.email_confirmed_at is not null) then
    raise exception 'KX006';
  end if;
  return query select c.name, v_inv.role from public.companies c where c.id = v_inv.company_id;
end;
$$;

revoke all on function public.invitation_preview(text) from public, anon, service_role;
grant execute on function public.invitation_preview(text) to authenticated;
