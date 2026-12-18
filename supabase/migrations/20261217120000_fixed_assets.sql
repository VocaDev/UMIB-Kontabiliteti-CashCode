-- Kontix #216: Pajisjet, simple depreciation (notes/product-spec.md job 3, #81; post_depreciation in
-- notes/database.md). The admin or the accountant registers an asset (name, purchase date, cost without VAT,
-- useful life in years, three accounts from the chart), and once a month posts one entry for all assets
-- through ledger_post_entry (source 'depreciation'): debit the expense account (6300), credit the
-- accumulated depreciation (1290). No VAT line. The purchase itself is booked by its invoice, not here.
--
-- The schedule is straight-line over useful_life_years × 12 months:
--   * it starts in the month after the purchase month (bought on 19 October, first month November);
--   * each month is the cost / months rounded down to the cent, and the last month takes the rest, so the
--     months add up to the cost exactly and none is ever negative. 1 200.00 over 5 years is 20.00 a month.
-- Each month posts that month's amount only: an asset bought before Kontix carries its earlier depreciation
-- in the opening balances, so nothing is caught up. The useful lives are confirmed with ATK before go-live.
--
-- A mistake is corrected with Storno (reverse_entry): a run whose entry was reversed counts as not posted, so
-- the asset can be corrected and the month posted again. The reversed run stays in the history.
--
-- Errors: KX006 not the company's admin or accountant, or not a period of the user's companies; KX010 the
-- month is posted already, or the asset's amounts change after its depreciation was posted; KX004 the month
-- is sealed; KX007 nothing to depreciate that month; KX003 a wrong account (type, group or switched off);
-- KX001/KX005 from posting.

create table public.fixed_assets (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references public.companies (id),
  name                   text not null check (btrim(name) <> '' and length(name) <= 200),
  purchase_date          date not null,
  cost                   numeric(18,2) not null check (cost > 0),
  useful_life_years      int not null check (useful_life_years between 1 and 50),
  asset_account_id       uuid not null,  -- 1200 Pajisjet
  accumulated_account_id uuid not null,  -- 1290 Amortizimi i akumuluar
  expense_account_id     uuid not null,  -- 6300 Amortizimi
  created_at             timestamptz not null default now(),
  unique (id, company_id),
  check (accumulated_account_id <> asset_account_id),
  foreign key (asset_account_id, company_id) references public.accounts (id, company_id),
  foreign key (accumulated_account_id, company_id) references public.accounts (id, company_id),
  foreign key (expense_account_id, company_id) references public.accounts (id, company_id)
);
create index fixed_assets_company_idx on public.fixed_assets (company_id);

-- What was posted, per month and per asset. Append-only, like the journal. A month may have more than one run,
-- when the earlier ones were reversed; post_depreciation keeps it to one that isn't.
create table public.depreciation_runs (
  id         uuid primary key,
  company_id uuid not null references public.companies (id),
  period_id  uuid not null,
  entry_id   uuid not null,
  total      numeric(18,2) not null check (total > 0),
  posted_by  uuid,  -- no foreign key, like audit_log
  created_at timestamptz not null default now(),
  unique (id, company_id),
  foreign key (period_id, company_id) references public.periods (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);
create index depreciation_runs_period_idx on public.depreciation_runs (company_id, period_id);

create table public.depreciation_lines (
  id         uuid primary key default gen_random_uuid(),
  run_id     uuid not null,
  company_id uuid not null references public.companies (id),
  asset_id   uuid not null,
  amount     numeric(18,2) not null check (amount > 0),
  unique (run_id, asset_id),
  foreign key (run_id, company_id) references public.depreciation_runs (id, company_id),
  foreign key (asset_id, company_id) references public.fixed_assets (id, company_id)
);
create index depreciation_lines_asset_idx on public.depreciation_lines (asset_id);

create trigger depreciation_runs_append_only before update or delete on public.depreciation_runs
  for each row execute function public.reject_change();
create trigger depreciation_runs_no_truncate before truncate on public.depreciation_runs
  for each statement execute function public.reject_change();
create trigger depreciation_lines_append_only before update or delete on public.depreciation_lines
  for each row execute function public.reject_change();
create trigger depreciation_lines_no_truncate before truncate on public.depreciation_lines
  for each statement execute function public.reject_change();

-- The accounts must fit: the asset and its accumulated depreciation are fixed-asset accounts (class 1, so not
-- the bank or the receivables), the expense an expense account, all active posting accounts. Once the asset's
-- depreciation is posted and not reversed, only its name changes.
create function public.fixed_assets_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.purchase_date, new.cost, new.useful_life_years, new.asset_account_id,
                           new.accumulated_account_id, new.expense_account_id)
       is distinct from (old.purchase_date, old.cost, old.useful_life_years, old.asset_account_id,
                         old.accumulated_account_id, old.expense_account_id)
     and exists (select 1 from public.depreciation_lines l join public.depreciation_runs d on d.id = l.run_id
                 where l.asset_id = old.id
                   and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id)) then
    raise exception 'KX010';
  end if;
  if tg_op = 'INSERT' or (new.asset_account_id, new.accumulated_account_id, new.expense_account_id)
       is distinct from (old.asset_account_id, old.accumulated_account_id, old.expense_account_id) then
    if (select count(*) from public.accounts a
        where a.company_id = new.company_id and a.is_postable and a.is_active
          and ((a.id = new.asset_account_id and a.type = 'asset' and a.code like '1%')
            or (a.id = new.accumulated_account_id and a.type = 'asset' and a.code like '1%')
            or (a.id = new.expense_account_id and a.type = 'expense'))) <> 3 then
      raise exception 'KX003';
    end if;
  end if;
  return new;
end;
$$;
create trigger fixed_assets_check before insert or update on public.fixed_assets
  for each row execute function public.fixed_assets_check();

alter table public.fixed_assets enable row level security;
alter table public.depreciation_runs enable row level security;
alter table public.depreciation_lines enable row level security;
revoke all on public.fixed_assets, public.depreciation_runs, public.depreciation_lines
  from anon, authenticated, service_role;

grant select on public.fixed_assets, public.depreciation_runs, public.depreciation_lines to authenticated;
grant insert (company_id, name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id,
              expense_account_id),
      update (name, purchase_date, cost, useful_life_years, asset_account_id, accumulated_account_id, expense_account_id)
  on public.fixed_assets to authenticated;
create policy "read own companies" on public.fixed_assets
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "add as accountant" on public.fixed_assets
  for insert to authenticated with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "edit as accountant" on public.fixed_assets
  for update to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "read own companies" on public.depreciation_runs
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.depreciation_lines
  for select to authenticated using (public.company_role(company_id) is not null);

-- The update right on the name is only there for the row lock in post_depreciation (select … for share).
grant select, update (name) on public.fixed_assets to ledger_owner;
grant select, insert on public.depreciation_runs, public.depreciation_lines to ledger_owner;
create policy "ledger functions" on public.fixed_assets for select to ledger_owner using (true);
create policy "ledger lock" on public.fixed_assets for update to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.depreciation_runs for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.depreciation_lines for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- depreciation_schedule(cost, years, purchase_date, year, month): one asset in one month. monthly is the
-- regular amount, this_month what the month takes, accumulated the total through the month, by the schedule.
-- ---------------------------------------------------------------------------
create function public.depreciation_schedule(p_cost numeric, p_years int, p_purchase date, p_year int, p_month int)
returns table (monthly numeric, this_month numeric, accumulated numeric)
language sql
immutable
set search_path = ''
as $$
  select m::numeric(18,2),
         (case when k < 0 or k >= n then 0 when k = n - 1 then p_cost - m * (n - 1) else m end)::numeric(18,2),
         (case when k < 0 then 0 when k >= n - 1 then p_cost else m * (k + 1) end)::numeric(18,2)
  from (select p_years * 12 as n, trunc(p_cost / (p_years * 12), 2) as m,
               (p_year * 12 + p_month) - (extract(year from p_purchase)::int * 12 + extract(month from p_purchase)::int) - 1 as k) s;
$$;

-- ---------------------------------------------------------------------------
-- depreciation_preview(period): the company's assets in the month, for every member. Once the month is
-- posted, this_month is what was posted (depreciation_lines); a reversed run doesn't count. Amounts are text.
-- ---------------------------------------------------------------------------
create function public.depreciation_preview(p_period_id uuid)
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
           'asset_account_id', f.asset_account_id, 'accumulated_account_id', f.accumulated_account_id,
           'expense_account_id', f.expense_account_id)
           order by f.purchase_date, f.name, f.id), '[]')
    into v_assets
  from public.fixed_assets f
  cross join lateral public.depreciation_schedule(f.cost, f.useful_life_years, f.purchase_date, v_period.year, v_period.month) s
  left join public.depreciation_lines l on l.run_id = v_run.id and l.asset_id = f.id
  where f.company_id = v_period.company_id;

  return jsonb_build_object('period_id', v_period.id, 'year', v_period.year, 'month', v_period.month,
    'status', v_period.status, 'run_id', v_run.id, 'entry_id', v_run.entry_id, 'assets', v_assets,
    'total', (select coalesce(sum((a ->> 'this_month')::numeric), 0)::numeric(18,2)::text from jsonb_array_elements(v_assets) a));
end;
$$;

-- ---------------------------------------------------------------------------
-- post_depreciation(period): the admin or the accountant posts the month once, on its last day: debit each
-- expense account, credit each accumulated-depreciation account, summed over the assets. Returns the run id.
-- ---------------------------------------------------------------------------
create function public.post_depreciation(p_period_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period public.periods;
  v_assets jsonb;
  v_lines  jsonb;
  v_total  numeric;
  v_run    uuid := gen_random_uuid();
  v_entry  uuid;
begin
  select * into v_period from public.periods p where p.id = p_period_id;
  if v_period.id is null or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if exists (select 1 from public.depreciation_runs d
             where d.period_id = v_period.id
               and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id)) then
    raise exception 'KX010';
  end if;
  if v_period.status <> 'open' then
    raise exception 'KX004';
  end if;
  -- Nobody changes a cost or a life between the amounts read here and the lines written below.
  perform 1 from public.fixed_assets f where f.company_id = v_period.company_id order by f.id for share;
  select coalesce(jsonb_agg(a), '[]') into v_assets
  from jsonb_array_elements(public.depreciation_preview(v_period.id) -> 'assets') a
  where (a ->> 'this_month')::numeric > 0;
  if jsonb_array_length(v_assets) = 0 then
    raise exception 'KX007';
  end if;

  select sum((a ->> 'this_month')::numeric) into v_total from jsonb_array_elements(v_assets) a;
  select jsonb_agg(l - 'side' order by l ->> 'side' desc, l ->> 'account_id') into v_lines
  from (select jsonb_build_object('side', 'd', 'account_id', a ->> 'expense_account_id',
                 'debit', sum((a ->> 'this_month')::numeric)::numeric(18,2)::text, 'credit', '0') as l
        from jsonb_array_elements(v_assets) a group by a ->> 'expense_account_id'
        union all
        select jsonb_build_object('side', 'c', 'account_id', a ->> 'accumulated_account_id',
                 'debit', '0', 'credit', sum((a ->> 'this_month')::numeric)::numeric(18,2)::text)
        from jsonb_array_elements(v_assets) a group by a ->> 'accumulated_account_id') x;

  v_entry := public.ledger_post_entry(v_period.company_id,
    (make_date(v_period.year, v_period.month, 1) + interval '1 month - 1 day')::date,
    'Amortizimi · ' || lpad(v_period.month::text, 2, '0') || '.' || v_period.year, v_lines, 'depreciation', v_run);

  -- ledger_post_entry holds the company's chain-head lock until the end of the transaction, so of two runs at
  -- once the second gets here after the first is committed: it finds it, and its raise undoes its entry too.
  if exists (select 1 from public.depreciation_runs d
             where d.period_id = v_period.id
               and not exists (select 1 from public.journal_entries r where r.reversal_of = d.entry_id)) then
    raise exception 'KX010';
  end if;
  insert into public.depreciation_runs (id, company_id, period_id, entry_id, total, posted_by)
  values (v_run, v_period.company_id, v_period.id, v_entry, v_total, public.current_user_id());
  insert into public.depreciation_lines (run_id, company_id, asset_id, amount)
  select v_run, v_period.company_id, (a ->> 'asset_id')::uuid, (a ->> 'this_month')::numeric
  from jsonb_array_elements(v_assets) a;
  return v_run;
end;
$$;

alter function public.post_depreciation(uuid) owner to ledger_owner;
revoke all on function public.fixed_assets_check() from public, anon, authenticated, service_role;
revoke all on function public.depreciation_schedule(numeric, int, date, int, int), public.depreciation_preview(uuid),
  public.post_depreciation(uuid) from public, anon, service_role;
grant execute on function public.depreciation_schedule(numeric, int, date, int, int), public.depreciation_preview(uuid),
  public.post_depreciation(uuid) to authenticated;
grant execute on function public.depreciation_schedule(numeric, int, date, int, int), public.depreciation_preview(uuid)
  to ledger_owner;
