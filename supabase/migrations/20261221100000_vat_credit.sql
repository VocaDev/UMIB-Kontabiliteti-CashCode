-- Kontix #384: the VAT credit of the months before is used before anything is asked for.
--
-- A return below zero is VAT to carry forward. ATK's form takes it in box 68 ("VAT credit carried forward
-- from previous period") of the next return, and box 72 = 30 - 67 - 68 is what is paid; box 71 is what is
-- left for the month after. Kontix now counts the same three amounts:
--   credit_before  box 68: the credit left after the returns filed before this month
--   to_pay         box 72: greatest(vat_due - credit_before, 0)
--   credit_left    box 71: greatest(credit_before - vat_due, 0) (a refund claim, box 70, is outside Kontix)
-- vat_due stays the month's own result (30 - 67), and the boxes of the month don't change.
--
-- Only a filed return gives credit: until a month is declared its result can still change. While a month with
-- VAT between the last filed return and this one waits to be declared, nothing is carried over it
-- (credit_before is 0) and credit_waits_for names it, so the same credit is never counted twice.

-- What the return took over, kept with it. The other two amounts follow from it and vat_due.
alter table public.vat_returns
  add column credit_before numeric(18,2) not null default 0 check (credit_before >= 0);
comment on column public.vat_returns.credit_before is
  'Box 68: the credit of earlier returns when this one was filed. To pay = greatest(vat_due - credit_before, 0)';

-- ---------------------------------------------------------------------------
-- vat_credit_before: the credit the earlier returns gave, minus what any filed return has already used.
-- Counting what was used, and not only the last return, keeps a month filed late from using it again.
-- ---------------------------------------------------------------------------
create function public.vat_credit_before(p_company_id uuid, p_year int, p_month int)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0,
      coalesce(sum(greatest(-r.vat_due, 0)) filter (where (p.year, p.month) < (p_year, p_month)), 0)
    - coalesce(sum(least(r.credit_before, greatest(r.vat_due, 0))), 0))::numeric(18,2)
  from public.vat_returns r
  join public.periods p on p.id = r.period_id and p.company_id = r.company_id
  where r.company_id = p_company_id and (p.year, p.month) <> (p_year, p_month);
$$;

-- The returns filed until now get the credit they should have shown, in the order of their months.
-- The append-only trigger is off for this one new column only.
alter table public.vat_returns disable trigger vat_returns_append_only;
do $$
declare
  v_return record;
begin
  for v_return in
    select r.id, r.company_id, p.year, p.month
    from public.vat_returns r join public.periods p on p.id = r.period_id and p.company_id = r.company_id
    order by r.company_id, p.year, p.month
  loop
    update public.vat_returns
    set credit_before = public.vat_credit_before(v_return.company_id, v_return.year, v_return.month)
    where id = v_return.id;
  end loop;
end;
$$;
alter table public.vat_returns enable trigger vat_returns_append_only;

-- ---------------------------------------------------------------------------
-- vat_credit_data: the credit part of the return of one month, for the preview and the filing.
-- ---------------------------------------------------------------------------
create function public.vat_credit_data(p_company_id uuid, p_year int, p_month int, p_vat_due numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_filed       numeric;
  v_waits_year  int;
  v_waits_month int;
  v_before      numeric;
begin
  -- A filed return keeps the credit it was filed with
  select r.credit_before into v_filed
  from public.vat_returns r join public.periods p on p.id = r.period_id and p.company_id = r.company_id
  where r.company_id = p_company_id and p.year = p_year and p.month = p_month;

  if v_filed is null then
    -- The first month with VAT, after the last filed return before this month, that isn't declared
    select p.year, p.month into v_waits_year, v_waits_month
    from public.periods p
    where p.company_id = p_company_id and (p.year, p.month) < (p_year, p_month)
      and (p.year, p.month) > all (
        select f.year, f.month from public.vat_returns r
        join public.periods f on f.id = r.period_id and f.company_id = r.company_id
        where r.company_id = p_company_id and (f.year, f.month) < (p_year, p_month))
      and exists (select 1 from public.journal_entries e join public.journal_lines l on l.entry_id = e.id
                  where e.company_id = p_company_id and e.period_id = p.id and l.vat_code_id is not null)
    order by p.year, p.month
    limit 1;
  end if;

  v_before := case when v_filed is not null then v_filed
                   when v_waits_year is not null then 0
                   else public.vat_credit_before(p_company_id, p_year, p_month) end;
  return jsonb_build_object(
    'credit_before', v_before::numeric(18,2)::text,
    'to_pay', greatest(p_vat_due - v_before, 0)::numeric(18,2)::text,
    'credit_left', greatest(v_before - p_vat_due, 0)::numeric(18,2)::text,
    'credit_waits_for', case when v_waits_year is null then null
      else v_waits_year || '-' || lpad(v_waits_month::text, 2, '0') end);
end;
$$;

-- ---------------------------------------------------------------------------
-- vat_return_preview and file_vat_return, from 20261129110000_vat_return.sql, with the credit added.
-- create or replace keeps their owner and rights.
-- ---------------------------------------------------------------------------
create or replace function public.vat_return_preview(p_period_id uuid)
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
  v_data := v_data || public.vat_credit_data(v_period.company_id, v_period.year, v_period.month,
                                             (v_data ->> 'vat_due')::numeric);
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

create or replace function public.file_vat_return(p_period_id uuid, p_edi_ref text)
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
  -- and one that waited on the lock meets the VAT lock. Two filings of one company take turns here too,
  -- so the second sees the credit the first has used.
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
  v_data := v_data || public.vat_credit_data(v_period.company_id, v_period.year, v_period.month,
                                             (v_data ->> 'vat_due')::numeric);

  insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, credit_before,
    boxes, filed_by, filed_at)
  values (v_period.company_id, v_period.id, btrim(p_edi_ref), (v_data ->> 'sales_vat')::numeric,
    (v_data ->> 'purchase_vat')::numeric, (v_data ->> 'vat_due')::numeric, (v_data ->> 'credit_before')::numeric,
    jsonb_build_object('sales', v_data -> 'sales', 'purchases', v_data -> 'purchases'), v_user, v_now)
  returning id into v_id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_period.company_id, v_user, 'user', 'file_vat', 'vat_returns', v_id,
    jsonb_build_object('year', v_period.year, 'month', v_period.month, 'edi_ref', btrim(p_edi_ref),
                       'vat_due', v_data ->> 'vat_due', 'credit_before', v_data ->> 'credit_before',
                       'to_pay', v_data ->> 'to_pay'));

  return (v_data - 'problems') || jsonb_build_object(
    'id', v_id, 'period_id', v_period.id, 'year', v_period.year, 'month', v_period.month,
    'edi_ref', btrim(p_edi_ref), 'filed_by', v_user, 'filed_at', v_now);
end;
$$;

alter function public.vat_credit_before(uuid, int, int) owner to ledger_owner;
alter function public.vat_credit_data(uuid, int, int, numeric) owner to ledger_owner;
revoke all on function public.vat_credit_before(uuid, int, int) from public, anon, authenticated, service_role;
revoke all on function public.vat_credit_data(uuid, int, int, numeric) from public, anon, authenticated, service_role;
