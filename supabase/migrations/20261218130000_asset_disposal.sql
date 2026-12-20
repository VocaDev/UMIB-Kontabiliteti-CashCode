-- Kontix #233: an asset is sold or scrapped. dispose_asset takes its cost and its accumulated depreciation off
-- the books and books the gain or the loss, in one entry through ledger_post_entry (source 'depreciation'):
--
--   debit  the accumulated depreciation          debit  6840 the loss (when there is one)
--   debit  the buyer's money (2430, or the bank  credit the asset's cost
--          or cash account the caller names)     credit 7090 the gain (when there is one)
--
-- No VAT line: the proceeds are without VAT. Whether the sale needs an invoice with VAT is for the accountant.
--
-- The accumulated depreciation is what the books hold for this asset: the posted months, plus the schedule for
-- the months before Kontix, which the opening balances carry. So the entry leaves nothing of the asset behind.
-- The month of the sale counts if its depreciation is posted before the sale, and not otherwise; after the sale
-- the asset has no more depreciation and is off the list. Earlier open months must be posted first.
--
-- A mistake is corrected with Storno (reverse_entry), as in 20261217120000: a reversed disposal doesn't count.
--
-- Errors: KX006 not the company's admin or accountant; KX010 disposed already; KX005/KX004 no month for the
-- date, or a sealed one; KX007 a date before the purchase or before
-- the books of Kontix, or a wrong amount; KX027 an earlier open month has no
-- depreciation posted for this asset; KX028 a later month has; KX003 a wrong account.

-- Vehicles get their own accumulated depreciation, next to 1290 for the equipment: in new companies from the
-- template, in the ones that exist from here. A company that already uses the code 1291 keeps its own account.
insert into public.account_templates (code, name_sq, name_en, type) values
  ('1291', 'Amortizimi i akumuluar i automjeteve', 'Accumulated depreciation of vehicles', 'asset');
insert into public.accounts (company_id, code, name_sq, name_en, type)
select a.company_id, t.code, t.name_sq, t.name_en, t.type
from public.accounts a cross join public.account_templates t
where a.code = '1210' and t.code = '1291'
on conflict (company_id, code) do nothing;

-- Append-only, like the journal. An asset may have more than one row, when the earlier ones were reversed.
create table public.asset_disposals (
  id            uuid primary key,
  company_id    uuid not null references public.companies (id),
  asset_id      uuid not null,
  entry_id      uuid not null,
  disposed_on   date not null,
  proceeds      numeric(18,2) not null check (proceeds >= 0),
  accumulated   numeric(18,2) not null check (accumulated >= 0),
  result        numeric(18,2) not null,  -- proceeds - (cost - accumulated): a gain above zero, a loss below
  last_month    date not null,           -- the first day of the last month that has depreciation
  disposed_by   uuid,  -- no foreign key, like audit_log
  created_at    timestamptz not null default now(),
  foreign key (asset_id, company_id) references public.fixed_assets (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);
create index asset_disposals_asset_idx on public.asset_disposals (asset_id);
create index asset_disposals_company_idx on public.asset_disposals (company_id);
create trigger asset_disposals_append_only before update or delete on public.asset_disposals
  for each row execute function public.reject_change();
create trigger asset_disposals_no_truncate before truncate on public.asset_disposals
  for each statement execute function public.reject_change();
alter table public.asset_disposals enable row level security;
revoke all on public.asset_disposals from anon, authenticated, service_role;
grant select on public.asset_disposals to authenticated;
create policy "read own companies" on public.asset_disposals
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.asset_disposals to ledger_owner;
create policy "ledger functions" on public.asset_disposals for all to ledger_owner using (true) with check (true);

-- The disposal that counts, if any: not a reversed one.
create function public.asset_disposal(p_asset_id uuid)
returns public.asset_disposals
language sql
stable
set search_path = ''
as $$
  select d from public.asset_disposals d
  where d.asset_id = p_asset_id
    and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id)
  limit 1;
$$;

-- A disposed asset keeps its amounts and accounts, also when nothing was posted for it before the sale.
create function public.fixed_assets_disposed_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (public.asset_disposal(old.id)).id is not null then
    raise exception 'KX010';
  end if;
  return new;
end;
$$;
create trigger fixed_assets_disposed_check before update on public.fixed_assets
  for each row when ((new.purchase_date, new.cost, new.useful_life_years, new.asset_account_id,
                      new.accumulated_account_id, new.expense_account_id)
    is distinct from (old.purchase_date, old.cost, old.useful_life_years, old.asset_account_id,
                      old.accumulated_account_id, old.expense_account_id))
  execute function public.fixed_assets_disposed_check();

-- ---------------------------------------------------------------------------
-- asset_month(asset, year, month): depreciation_schedule, ended by a disposal. disposal_id is null while the
-- company has the asset. listed is false in the months after the disposal.
-- ---------------------------------------------------------------------------
create function public.asset_month(p_asset public.fixed_assets, p_year int, p_month int)
returns table (monthly numeric, this_month numeric, accumulated numeric, listed boolean,
               disposal_id uuid, disposed_on date, proceeds numeric, result numeric)
language sql
stable
set search_path = ''
as $$
  select s.monthly,
         case when d.last_month < m.first then 0 else s.this_month end::numeric(18,2),
         case when d.last_month < m.first then d.accumulated else s.accumulated end::numeric(18,2),
         d.id is null or date_trunc('month', d.disposed_on) >= m.first,
         d.id, d.disposed_on, d.proceeds, d.result
  from (select make_date(p_year, p_month, 1) as first) m
  cross join lateral public.depreciation_schedule(p_asset.cost, p_asset.useful_life_years, p_asset.purchase_date, p_year, p_month) s
  left join lateral public.asset_disposal(p_asset.id) d on d.id is not null;
$$;

-- ---------------------------------------------------------------------------
-- asset_booked(asset, month): what the books hold for the asset at the end of that month. start is the first
-- month Kontix holds (an opening entry of 31 December or of 1 January holds the depreciation through December),
-- accumulated is the schedule before it plus the posted months, and last is the last month posted, also a later
-- one. A month that was sealed without this asset isn't in it, so it can be less than the schedule.
-- ---------------------------------------------------------------------------
create function public.asset_booked(p_asset public.fixed_assets, p_month date)
returns table (start date, accumulated numeric, last date)
language sql
stable
set search_path = ''
as $$
  with s as (
    select coalesce(
      (select date_trunc('month', min(e.entry_date) + 1)::date from public.journal_entries e
       where e.company_id = p_asset.company_id and e.source = 'opening'
         and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)),
      (select min(make_date(p.year, p.month, 1)) from public.periods p where p.company_id = p_asset.company_id)) as start
  ), posted as (
    select make_date(p.year, p.month, 1) as month, l.amount
    from public.depreciation_lines l
    join public.depreciation_runs d on d.id = l.run_id
    join public.periods p on p.id = d.period_id
    where l.asset_id = p_asset.id and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id)
  )
  select s.start,
         least(p_asset.cost, b.accumulated + coalesce((select sum(x.amount) from posted x where x.month between s.start and p_month), 0)),
         (select max(x.month) from posted x)
  from s cross join lateral public.depreciation_schedule(p_asset.cost, p_asset.useful_life_years, p_asset.purchase_date,
    extract(year from s.start - interval '1 month')::int, extract(month from s.start - interval '1 month')::int) b;
$$;

-- depreciation_preview: as in 20261217120000, without the assets disposed of before the month, and with
-- disposed_on, proceeds and result (null while the company has the asset). book_value is what a sale in this month
-- takes off the books (asset_booked); left is the plan.
create or replace function public.depreciation_preview(p_period_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_period public.periods;
  v_run    public.depreciation_runs;
  v_assets jsonb;
begin
  select * into v_period from public.periods p where p.id = p_period_id;
  if v_period.id is null or public.company_role(v_period.company_id) is null then
    raise exception 'KX006';
  end if;
  select d.* into v_run from public.depreciation_runs d
  where d.period_id = v_period.id
    and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id);

  select coalesce(jsonb_agg(jsonb_build_object('asset_id', f.id, 'name', f.name, 'purchase_date', f.purchase_date,
           'cost', f.cost::text, 'years', f.useful_life_years, 'monthly', s.monthly::text,
           'first_month', to_char(f.purchase_date + interval '1 month', 'YYYY-MM'),
           'last_month', to_char(f.purchase_date + make_interval(months => f.useful_life_years * 12), 'YYYY-MM'),
           'this_month', (case when v_run.id is null then s.this_month else coalesce(l.amount, 0) end)::numeric(18,2)::text,
           'accumulated', s.accumulated::text, 'left', (f.cost - s.accumulated)::numeric(18,2)::text,
           'book_value', (f.cost - b.accumulated)::numeric(18,2)::text,
           'asset_account_id', f.asset_account_id, 'accumulated_account_id', f.accumulated_account_id,
           'expense_account_id', f.expense_account_id,
           'disposed_on', s.disposed_on, 'proceeds', s.proceeds::text, 'result', s.result::text)
           order by f.purchase_date, f.name, f.id), '[]')
    into v_assets
  from public.fixed_assets f
  cross join lateral public.asset_month(f, v_period.year, v_period.month) s
  cross join lateral public.asset_booked(f, make_date(v_period.year, v_period.month, 1)) b
  left join public.depreciation_lines l on l.run_id = v_run.id and l.asset_id = f.id
  where f.company_id = v_period.company_id and s.listed;

  return jsonb_build_object('period_id', v_period.id, 'year', v_period.year, 'month', v_period.month,
    'status', v_period.status, 'run_id', v_run.id, 'entry_id', v_run.entry_id, 'assets', v_assets,
    'total', (select coalesce(sum((a ->> 'this_month')::numeric), 0)::numeric(18,2)::text from jsonb_array_elements(v_assets) a));
end;
$$;

-- month_depreciation: as in 20261218120000_close_year.sql, so a month after the disposal isn't 'missing' because of it.
create or replace function public.month_depreciation(p_period_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.depreciation_runs r where r.period_id = p.id
                   and not exists (select 1 from public.journal_entries x where x.reversal_of = r.entry_id)) then 'posted'
    when exists (select 1 from public.fixed_assets f
                 cross join lateral public.asset_month(f, p.year, p.month) s
                 where f.company_id = p.company_id and s.this_month > 0) then 'missing'
    else 'none' end
  from public.periods p where p.id = p_period_id;
$$;

-- ---------------------------------------------------------------------------
-- dispose_asset(asset, date, proceeds, account): once. Returns the disposal's id. proceeds 0 is a scrapped
-- asset. The account is where the buyer's money goes: 2430 "Të arkëtueshme të tjera" unless the caller names
-- another receivable (24xx), bank or cash account (26xx).
-- ---------------------------------------------------------------------------
create function public.dispose_asset(p_asset_id uuid, p_date date, p_proceeds numeric, p_account_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset    public.fixed_assets;
  v_month    date := date_trunc('month', p_date)::date;
  v_start    date;  -- the first month the books of Kontix hold: earlier ones are in the opening balances
  v_last     date;
  v_accum    numeric;
  v_result   numeric;
  v_money    uuid;
  v_other    uuid;
  v_lines    jsonb;
  v_disposal uuid := gen_random_uuid();
  v_entry    uuid;
begin
  -- The lock: of two disposals at once the second waits and finds the first; post_depreciation waits too.
  select * into v_asset from public.fixed_assets f where f.id = p_asset_id for update;
  if v_asset.id is null or coalesce(public.company_role(v_asset.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if (public.asset_disposal(v_asset.id)).id is not null then
    raise exception 'KX010';
  end if;
  if p_date is null or p_date < v_asset.purchase_date
     or p_proceeds is null or p_proceeds < 0 or p_proceeds <> round(p_proceeds, 2) then
    raise exception 'KX007';
  end if;

  select b.start, b.accumulated, b.last into v_start, v_accum, v_last from public.asset_booked(v_asset, v_month) b;
  if v_month < v_start then  -- before Kontix: that sale is already in the opening balances
    raise exception 'KX007';
  end if;

  -- Every open month from there to the sale with an amount of this asset is posted, and none after the sale.
  if exists (select 1 from public.periods p
             cross join lateral public.depreciation_schedule(v_asset.cost, v_asset.useful_life_years, v_asset.purchase_date, p.year, p.month) s
             where p.company_id = v_asset.company_id and p.status = 'open' and s.this_month > 0
               and make_date(p.year, p.month, 1) >= v_start and make_date(p.year, p.month, 1) < v_month
               and not exists (select 1 from public.depreciation_lines l join public.depreciation_runs d on d.id = l.run_id
                               where l.asset_id = v_asset.id and d.period_id = p.id
                                 and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id))) then
    raise exception 'KX027';
  end if;
  if v_last > v_month then
    raise exception 'KX028';
  end if;
  -- The month of the sale has depreciation only if it was posted already.
  if v_last is distinct from v_month then
    v_last := (v_month - interval '1 month')::date;
  end if;
  v_result := p_proceeds - (v_asset.cost - v_accum);

  if p_proceeds > 0 then
    select a.id into v_money from public.accounts a
    where a.company_id = v_asset.company_id and a.type = 'asset' and a.is_postable and a.is_active
      and case when p_account_id is null then a.code = '2430' else a.id = p_account_id and a.code ~ '^2[46]' end;
    if v_money is null then
      raise exception 'KX003';
    end if;
  end if;
  if v_result <> 0 then
    select a.id into v_other from public.accounts a
    where a.company_id = v_asset.company_id and a.is_postable and a.is_active
      and a.code = case when v_result > 0 then '7090' else '6840' end
      and a.type = case when v_result > 0 then 'revenue' else 'expense' end;
    if v_other is null then
      raise exception 'KX003';
    end if;
  end if;

  select jsonb_agg(jsonb_build_object('account_id', x.account, 'debit', x.debit::numeric(18,2)::text, 'credit', x.credit::numeric(18,2)::text) order by x.n)
    into v_lines
  from (values (1, v_asset.accumulated_account_id, v_accum, 0::numeric),
               (2, v_money, p_proceeds, 0),
               (3, v_other, greatest(-v_result, 0), 0),
               (4, v_asset.asset_account_id, 0, v_asset.cost),
               (5, v_other, 0, greatest(v_result, 0))) x (n, account, debit, credit)
  where x.debit > 0 or x.credit > 0;
  v_entry := public.ledger_post_entry(v_asset.company_id, p_date,
    case when p_proceeds > 0 then 'Shitja e pajisjes · ' else 'Nxjerrja nga përdorimi · ' end || v_asset.name,
    v_lines, 'depreciation', v_disposal);
  insert into public.asset_disposals (id, company_id, asset_id, entry_id, disposed_on, proceeds, accumulated, result, last_month, disposed_by)
  values (v_disposal, v_asset.company_id, v_asset.id, v_entry, p_date, p_proceeds, v_accum, v_result, v_last, public.current_user_id());
  return v_disposal;
end;
$$;

alter function public.dispose_asset(uuid, date, numeric, uuid) owner to ledger_owner;
revoke all on function public.fixed_assets_disposed_check() from public, anon, authenticated, service_role;
revoke all on function public.asset_disposal(uuid), public.asset_month(public.fixed_assets, int, int),
  public.asset_booked(public.fixed_assets, date), public.dispose_asset(uuid, date, numeric, uuid) from public, anon, service_role;
grant execute on function public.asset_disposal(uuid), public.asset_month(public.fixed_assets, int, int),
  public.asset_booked(public.fixed_assets, date) to authenticated, ledger_owner;
grant execute on function public.dispose_asset(uuid, date, numeric, uuid) to authenticated;
