-- Kontix #154, part 2: a company can post from 1 January of next year.
-- create_company made the 12 months of one year only, so a company made in November could not post
-- on 4 January (KX005). Now:
--   1. create_company also opens the 12 months of the year after,
--   2. open_next_year lets a company's admin open next year's months when they are missing,
--   3. every existing company gets next year's months now.
-- All three add only open, empty months and skip the ones that exist, so running them twice is safe.

-- ---------------------------------------------------------------------------
-- 1. create_company: the same as in 20261114150000_companies_periods.sql, with the year after too.
-- ---------------------------------------------------------------------------
create or replace function public.create_company(
  p_name           text,
  p_nui            text    default null,
  p_business_kind  text    default null,
  p_vat_registered boolean default false,
  p_vat_number     text    default null,
  p_year           int     default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_year    int := coalesce(p_year, extract(year from current_date)::int);
  v_company uuid;
begin
  if v_user is null then
    raise exception 'KX006';
  end if;

  insert into public.companies (name, nui, business_kind, vat_registered, vat_number, created_by)
  values (btrim(p_name), nullif(btrim(p_nui), ''), nullif(btrim(p_business_kind), ''),
          coalesce(p_vat_registered, false), nullif(btrim(p_vat_number), ''), v_user)
  returning id into v_company;

  insert into public.company_members (company_id, user_id, role) values (v_company, v_user, 'admin');
  insert into public.chain_heads (company_id) values (v_company);

  insert into public.periods (company_id, year, month)
  select v_company, y, m from generate_series(v_year, v_year + 1) as y, generate_series(1, 12) as m;

  insert into public.accounts (company_id, code, name_sq, name_en, type)
  select v_company, t.code, t.name_sq, t.name_en, t.type from public.account_templates t;

  insert into public.categories (company_id, direction, label_sq, label_en, account_id, default_vat_code_id)
  select v_company, c.direction, c.label_sq, c.label_en, a.id, v.id
  from public.category_templates c
  join public.accounts a on a.company_id = v_company and a.code = c.account_code
  left join public.vat_codes v on v.code = c.default_vat_code;

  insert into public.posting_accounts (company_id, purpose, account_id)
  select v_company, p.purpose, a.id
  from public.posting_account_templates p
  join public.accounts a on a.company_id = v_company and a.code = p.account_code;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_company, v_user, 'user', 'create_company', 'companies', v_company,
          jsonb_build_object('year', v_year));

  return v_company;
end;
$$;

-- create or replace keeps the grants; these repeat them so the rights are visible here.
revoke all on function public.create_company(text, text, text, boolean, text, int) from public, anon;
grant execute on function public.create_company(text, text, text, boolean, text, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. open_next_year: the company's admin opens the 12 months of next year (the year after today).
-- Returns how many months it added: 12, or 0 when they were all there. Only the admin, because
-- opening a year is a company setting. No year parameter, so nobody opens 1990 or 2099 by mistake.
-- ---------------------------------------------------------------------------
create function public.open_next_year(p_company_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_year  int := extract(year from current_date)::int + 1;
  v_added int;
begin
  if v_user is null or public.company_role(p_company_id) is distinct from 'admin' then
    raise exception 'KX006';
  end if;

  insert into public.periods (company_id, year, month)
  select p_company_id, v_year, m from generate_series(1, 12) as m
  on conflict (company_id, year, month) do nothing;
  get diagnostics v_added = row_count;

  if v_added > 0 then
    insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
    values (p_company_id, v_user, 'user', 'open_year', 'companies', p_company_id,
            jsonb_build_object('year', v_year, 'months', v_added));
  end if;

  return v_added;
end;
$$;

revoke all on function public.open_next_year(uuid) from public, anon;
grant execute on function public.open_next_year(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Every company that exists now gets the months of next year.
-- ---------------------------------------------------------------------------
insert into public.periods (company_id, year, month)
select c.id, extract(year from current_date)::int + 1, m
from public.companies c, generate_series(1, 12) as m
on conflict (company_id, year, month) do nothing;
