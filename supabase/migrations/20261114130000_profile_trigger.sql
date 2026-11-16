-- Kontix #80, part 1: every user gets a profiles row, made by a trigger on auth.users.
-- The test sign-in (#76) uses accounts made by hand in the Supabase dashboard, with no metadata,
-- so every value has a default. The real sign-up (#66) will pass full_name, account_type and locale
-- in the user's metadata; only allowed values are taken from it. is_platform_admin never is:
-- the user writes his own metadata.

create function public.create_profile(p_user_id uuid, p_email text, p_meta jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(p_meta, '{}'::jsonb);
begin
  insert into public.profiles (id, full_name, account_type, locale)
  values (
    p_user_id,
    -- The name from sign-up, or the part of the email before the @
    coalesce(nullif(btrim(v_meta ->> 'full_name'), ''), split_part(coalesce(p_email, ''), '@', 1)),
    -- Own business is the default mode (spec version 2); it can be changed in the settings
    case when v_meta ->> 'account_type' in ('accountant', 'business') then v_meta ->> 'account_type' else 'business' end,
    case when v_meta ->> 'locale' in ('sq', 'en') then v_meta ->> 'locale' else 'sq' end
  )
  on conflict (id) do nothing;
end;
$$;

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_profile(new.id, new.email, new.raw_user_meta_data);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Nobody calls these directly. A trigger fires without the EXECUTE right, so the trigger still works.
revoke all on function public.create_profile(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- The accounts made before this migration (the team's test accounts) get their row too.
select public.create_profile(u.id, u.email, u.raw_user_meta_data) from auth.users u;
