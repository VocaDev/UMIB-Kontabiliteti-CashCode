-- Kontix #182: the VAT return behind the four filing steps on Muaji (product-spec.md, "VAT filing").
-- Steps 1 to 3 (check the books, export them, file on ATK's EDI) are on the screen: vat_return_preview
-- gives the totals per box and the problems that block filing. Step 4 is file_vat_return: the EDI
-- number is required, and the month's totals are saved with it, once per month. From then on no new
-- line with a VAT code can be posted in that month (the VAT lock, KX013). VAT-registered companies only.

create table public.vat_returns (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  period_id    uuid not null,
  edi_ref      text not null check (btrim(edi_ref) <> '' and length(edi_ref) <= 100),
  sales_vat    numeric(18,2) not null,  -- box 30 of the sales book
  purchase_vat numeric(18,2) not null,  -- box 67 of the purchase book
  vat_due      numeric(18,2) not null,  -- 30 - 67; below 0 is VAT to carry forward or reclaim
  boxes        jsonb not null,          -- {"sales": {"c9": "0.00", ...}, "purchases": {"c31": "0.00", ...}}
  filed_by     uuid,  -- no foreign key, like audit_log: the record outlives a deleted user
  filed_at     timestamptz not null default now(),
  unique (company_id, period_id),
  foreign key (period_id, company_id) references public.periods (id, company_id)
);

create trigger vat_returns_append_only
  before update or delete on public.vat_returns
  for each row execute function public.reject_change();
create trigger vat_returns_no_truncate
  before truncate on public.vat_returns
  for each statement execute function public.reject_change();

alter table public.vat_returns enable row level security;
revoke all on public.vat_returns from anon, authenticated, service_role;
grant select on public.vat_returns to authenticated;
grant select, insert on public.vat_returns to ledger_owner;
create policy "read own companies" on public.vat_returns
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "ledger files returns" on public.vat_returns
  for all to ledger_owner using (true) with check (true);

grant select on public.vat_book_lines, public.vat_book_documents, public.vat_sales_book,
  public.vat_purchase_book to ledger_owner;

-- ---------------------------------------------------------------------------
-- The VAT lock (KX013, architecture.md section 8): a journal line with a VAT code is refused in a
-- month whose return is filed. A line without VAT can still be posted until the month is sealed.
-- file_vat_return holds the chain-head lock, so a posting that waited on it sees the filed return here.
-- ---------------------------------------------------------------------------
create function public.reject_vat_line_after_filing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.vat_code_id is not null and exists (
       select 1 from public.journal_entries e
       join public.vat_returns r on r.company_id = e.company_id and r.period_id = e.period_id
       where e.id = new.entry_id) then
    raise exception 'KX013';
  end if;
  return new;
end;
$$;

create trigger journal_lines_vat_lock
  before insert on public.journal_lines
  for each row execute function public.reject_vat_line_after_filing();

-- ---------------------------------------------------------------------------
-- vat_return_data: the month's totals per box and the problems, for one company. Internal: the two
-- functions below check the caller first.
-- A problem is a purchase-book row with a domestic box (31, 33, 43, 45, 47, 49) and no supplier NUI.
-- Imports and services from abroad have no Kosovo NUI, so they aren't problems.
-- ---------------------------------------------------------------------------
create function public.vat_return_data(p_company_id uuid, p_year int, p_month int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sales_cols text[] := array['c9', 'c10a', 'c10b', 'c10c', 'c10', 'c11', 'c12', 'c16', 'c20', 'c24',
    'c28', 'k1', 'c14', 'c18', 'c22', 'c26', 'k2', 'c30'];
  v_purchase_cols text[] := array['c31', 'c32', 'c33', 'c34', 'c35', 'c39', 'c43', 'c47', 'c53', 'c57',
    'c61', 'c65', 'k1', 'c37', 'c41', 'c45', 'c49', 'c51', 'c55', 'c59', 'c63', 'k2', 'c67'];
  v_sales     jsonb;
  v_purchases jsonb;
  v_problems  jsonb;
begin
  with s as (
    select kv.key, sum(kv.value::numeric) as v
    from public.vat_sales_book b
    cross join lateral jsonb_each(to_jsonb(b)) kv
    where b.company_id = p_company_id and b.year = p_year and b.month = p_month and kv.key = any (v_sales_cols)
    group by kv.key)
  select jsonb_object_agg(c, coalesce(s.v, 0)::numeric(18,2)::text) into v_sales
  from unnest(v_sales_cols) as c left join s on s.key = c;

  with s as (
    select kv.key, sum(kv.value::numeric) as v
    from public.vat_purchase_book b
    cross join lateral jsonb_each(to_jsonb(b)) kv
    where b.company_id = p_company_id and b.year = p_year and b.month = p_month and kv.key = any (v_purchase_cols)
    group by kv.key)
  select jsonb_object_agg(c, coalesce(s.v, 0)::numeric(18,2)::text) into v_purchases
  from unnest(v_purchase_cols) as c left join s on s.key = c;

  select coalesce(jsonb_agg(jsonb_build_object(
      'problem', 'missing_supplier_nui', 'entry_id', b.entry_id, 'entry_date', b.entry_date,
      'document_no', b.document_no, 'partner_name', b.partner_name) order by b.entry_date, b.document_no), '[]'::jsonb)
  into v_problems
  from public.vat_purchase_book b
  where b.company_id = p_company_id and b.year = p_year and b.month = p_month
    and coalesce(btrim(b.partner_nui), '') = ''
    and (b.c31 <> 0 or b.c33 <> 0 or b.c43 <> 0 or b.c45 <> 0 or b.c47 <> 0 or b.c49 <> 0);

  return jsonb_build_object(
    'sales', v_sales,
    'purchases', v_purchases,
    'sales_vat', v_sales ->> 'c30',
    'purchase_vat', v_purchases ->> 'c67',
    'vat_due', ((v_sales ->> 'c30')::numeric - (v_purchases ->> 'c67')::numeric)::numeric(18,2)::text,
    'problems', v_problems);
end;
$$;

-- ---------------------------------------------------------------------------
-- vat_return_preview: steps 1 to 3. Every member of a VAT-registered company may read it.
-- ---------------------------------------------------------------------------
create function public.vat_return_preview(p_period_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period record;
  v_return record;
  v_data   jsonb;
  v_ended  boolean;
begin
  select p.* into v_period from public.periods p where p.id = p_period_id;
  -- An unknown month, another company's month and a company without VAT look the same to the caller
  if v_period.id is null or public.company_role(v_period.company_id) is null
     or not (select c.vat_registered from public.companies c where c.id = v_period.company_id) then
    raise exception 'KX006';
  end if;

  v_data := public.vat_return_data(v_period.company_id, v_period.year, v_period.month);
  v_ended := current_date >= (make_date(v_period.year, v_period.month, 1) + interval '1 month')::date;
  select r.edi_ref, r.filed_at, r.filed_by into v_return
  from public.vat_returns r where r.company_id = v_period.company_id and r.period_id = v_period.id;

  return v_data || jsonb_build_object(
    'period_id', v_period.id,
    'year', v_period.year,
    'month', v_period.month,
    'month_ended', v_ended,
    'filed', v_return.edi_ref is not null,
    'edi_ref', v_return.edi_ref,
    'filed_at', v_return.filed_at,
    'filed_by', v_return.filed_by,
    'ready', v_return.edi_ref is null and v_ended and jsonb_array_length(v_data -> 'problems') = 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- file_vat_return: step 4. Admin or accountant of a VAT-registered company, once per month, after
-- the month has ended, with no problems left. A sealed month can still be filed.
-- ---------------------------------------------------------------------------
create function public.file_vat_return(p_period_id uuid, p_edi_ref text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period record;
  v_data   jsonb;
  v_id     uuid;
  v_user   uuid := public.current_user_id();
  v_now    timestamptz := now();
begin
  select p.* into v_period from public.periods p where p.id = p_period_id;
  if v_period.id is null
     or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant')
     or not (select c.vat_registered from public.companies c where c.id = v_period.company_id) then
    raise exception 'KX006';
  end if;
  if p_edi_ref is null or btrim(p_edi_ref) = '' or length(btrim(p_edi_ref)) > 100 then
    raise exception 'KX016';
  end if;

  -- The chain head of the company, as post_entry takes it: no posting runs while the totals are made,
  -- and one that waited on the lock meets the VAT lock.
  insert into public.chain_heads (company_id) values (v_period.company_id) on conflict (company_id) do nothing;
  perform 1 from public.chain_heads h where h.company_id = v_period.company_id for update;

  if exists (select 1 from public.vat_returns r where r.company_id = v_period.company_id and r.period_id = v_period.id) then
    raise exception 'KX010';
  end if;
  if current_date < (make_date(v_period.year, v_period.month, 1) + interval '1 month')::date then
    raise exception 'KX017';
  end if;
  v_data := public.vat_return_data(v_period.company_id, v_period.year, v_period.month);
  if jsonb_array_length(v_data -> 'problems') > 0 then
    raise exception 'KX009';
  end if;

  insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, boxes, filed_by, filed_at)
  values (v_period.company_id, v_period.id, btrim(p_edi_ref), (v_data ->> 'sales_vat')::numeric,
    (v_data ->> 'purchase_vat')::numeric, (v_data ->> 'vat_due')::numeric,
    jsonb_build_object('sales', v_data -> 'sales', 'purchases', v_data -> 'purchases'), v_user, v_now)
  returning id into v_id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_period.company_id, v_user, 'user', 'file_vat', 'vat_returns', v_id,
    jsonb_build_object('year', v_period.year, 'month', v_period.month, 'edi_ref', btrim(p_edi_ref),
                       'vat_due', v_data ->> 'vat_due'));

  return (v_data - 'problems') || jsonb_build_object(
    'id', v_id, 'period_id', v_period.id, 'year', v_period.year, 'month', v_period.month,
    'edi_ref', btrim(p_edi_ref), 'filed_by', v_user, 'filed_at', v_now);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights
-- ---------------------------------------------------------------------------
alter function public.reject_vat_line_after_filing() owner to ledger_owner;
alter function public.vat_return_data(uuid, int, int) owner to ledger_owner;
alter function public.vat_return_preview(uuid) owner to ledger_owner;
alter function public.file_vat_return(uuid, text) owner to ledger_owner;

revoke all on function public.reject_vat_line_after_filing() from public, anon, authenticated, service_role;
revoke all on function public.vat_return_data(uuid, int, int) from public, anon, authenticated, service_role;
revoke all on function public.vat_return_preview(uuid) from public, anon, service_role;
revoke all on function public.file_vat_return(uuid, text) from public, anon, service_role;
grant execute on function public.vat_return_preview(uuid) to authenticated;
grant execute on function public.file_vat_return(uuid, text) to authenticated;
