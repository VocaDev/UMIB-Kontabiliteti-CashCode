-- Kontix #392: the cost of the goods sold, from a count of what is left (periodic inventory).
--
-- Goods bought for resale go to 2100. Kontix has no stock cards, so nothing moved them to 6030 when they were sold,
-- and the profit of a shop was too high. Now the business counts what is left at the end of the month, at the
-- purchase price without VAT, and the difference is the cost of the goods sold:
--
--   goods at the start + bought in the month - left at the end = sold     debit 6030, credit 2100
--
-- The entry has the last day of the month. A mistake is corrected with Storno (reverse_entry): a reversed count
-- doesn't count, as with a payroll run, and the month can be counted again. A count equal to the books posts nothing.
--
-- Errors: KX006 not the company's admin or accountant; KX004 a sealed month; KX003 a missing account; KX010 counted
-- already; KX007 a negative count, or more than the books have (a purchase is missing); KX034 (new) a later month is
-- counted, and its cost was computed without this one.

alter table public.journal_entries drop constraint journal_entries_source_check;
alter table public.journal_entries add constraint journal_entries_source_check
  check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening',
                    'closing', 'depreciation', 'payroll', 'payment', 'z_report', 'vat_case', 'stock'));

-- ---------------------------------------------------------------------------
-- stock_counts: append-only, like the journal.
-- ---------------------------------------------------------------------------
create table public.stock_counts (
  id         uuid primary key,
  company_id uuid not null references public.companies (id),
  period_id  uuid not null,
  entry_id   uuid,  -- null when the count is what the books say
  book       numeric(18,2) not null,                       -- the goods in the books before the count
  counted    numeric(18,2) not null check (counted >= 0),  -- what is left, at the purchase price without VAT
  sold       numeric(18,2) not null check (sold >= 0),
  counted_by uuid,  -- no foreign key, like audit_log
  created_at timestamptz not null default clock_timestamp(),
  check (sold = book - counted),
  check ((entry_id is null) = (sold = 0)),
  foreign key (period_id, company_id) references public.periods (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);
create index stock_counts_period_idx on public.stock_counts (period_id);
create index stock_counts_company_idx on public.stock_counts (company_id);
create index stock_counts_entry_idx on public.stock_counts (entry_id);
create trigger stock_counts_append_only before update or delete on public.stock_counts
  for each row execute function public.reject_change();
create trigger stock_counts_no_truncate before truncate on public.stock_counts
  for each statement execute function public.reject_change();
alter table public.stock_counts enable row level security;
revoke all on public.stock_counts from anon, authenticated, service_role;
grant select on public.stock_counts to authenticated;
create policy "read own companies" on public.stock_counts
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.stock_counts to ledger_owner;
create policy "ledger functions" on public.stock_counts for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- stock_month: the goods of a month. Invoker rights, so a reader sees only his companies.
--   book     what is there to sell: the goods at the start, and what was bought in the month
--   sales    the product sales of the month (7010), without VAT
--   counted, sold, entry_id   the count that stands, or null
--   left_now the goods in the books at the end of the month; when it isn't what was counted, something was
--            posted after the count
-- A reversed count and its Storno are left out together: the Storno can have a later date than the month.
-- ---------------------------------------------------------------------------
create function public.stock_month(p_period_id uuid)
returns table (company_id uuid, last_day date, book numeric, sales numeric, counted numeric, sold numeric,
               entry_id uuid, left_now numeric, later_counted boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with p as (
    select x.id, x.company_id, make_date(x.year, x.month, 1) as first_day,
           (make_date(x.year, x.month, 1) + interval '1 month - 1 day')::date as last_day
    from public.periods x where x.id = p_period_id
  ), undone as (
    select c.entry_id from public.stock_counts c join p on p.company_id = c.company_id
    where exists (select 1 from public.journal_entries r where r.reversal_of = c.entry_id)
  ), standing as (
    select c.* from public.stock_counts c join p on p.id = c.period_id
    where c.entry_id is null or not exists (select 1 from undone u where u.entry_id = c.entry_id)
    order by c.created_at desc limit 1
  ), goods as (
    select coalesce(sum(l.debit - l.credit), 0) as amount
    from p join public.accounts a on a.company_id = p.company_id and a.code = '2100'
    join public.journal_lines l on l.account_id = a.id
    join public.journal_entries e on e.id = l.entry_id and e.entry_date <= p.last_day
    where not exists (select 1 from undone u where u.entry_id = e.id or u.entry_id = e.reversal_of)
  ), products as (
    select coalesce(sum(l.credit - l.debit), 0) as amount
    from p join public.accounts a on a.company_id = p.company_id and a.code = '7010'
    join public.journal_lines l on l.account_id = a.id
    join public.journal_entries e on e.id = l.entry_id and e.entry_date between p.first_day and p.last_day
    where e.source <> 'closing'
  )
  select p.company_id, p.last_day, (goods.amount + coalesce(s.sold, 0))::numeric(18,2), products.amount::numeric(18,2),
         s.counted, s.sold, s.entry_id, goods.amount::numeric(18,2),
         exists (select 1 from public.stock_counts c join public.periods x on x.id = c.period_id
                 where c.company_id = p.company_id and c.entry_id is not null
                   and make_date(x.year, x.month, 1) > p.first_day
                   and not exists (select 1 from undone u where u.entry_id = c.entry_id))
  from p cross join goods cross join products left join standing s on true;
$$;
revoke all on function public.stock_month(uuid) from public, anon, service_role;
grant execute on function public.stock_month(uuid) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- post_stock_count
-- ---------------------------------------------------------------------------
create function public.post_stock_count(p_period_id uuid, p_counted numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period public.periods;
  v_month  record;
  v_cost   uuid;
  v_goods  uuid;
  v_id     uuid := gen_random_uuid();
  v_entry  uuid;
  v_sold   numeric(18,2);
begin
  select * into v_period from public.periods p where p.id = p_period_id;
  if v_period.id is null or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_counted is null or p_counted < 0 or p_counted <> round(p_counted, 2) then
    raise exception 'KX007';
  end if;
  if v_period.status <> 'open' then
    raise exception 'KX004';
  end if;
  -- Two counts of one company take turns
  perform pg_advisory_xact_lock(hashtextextended(v_period.company_id::text || '/stock', 0));

  select m.* into v_month from public.stock_month(v_period.id) m;
  if v_month.entry_id is not null then
    raise exception 'KX010';
  end if;
  if v_month.later_counted then
    raise exception 'KX034';
  end if;
  if p_counted > v_month.book then
    raise exception 'KX007';
  end if;

  v_sold := v_month.book - p_counted;
  if v_sold > 0 then
    select max(a.id::text) filter (where a.code = '6030')::uuid, max(a.id::text) filter (where a.code = '2100')::uuid
      into v_cost, v_goods
    from public.accounts a where a.company_id = v_period.company_id and a.code in ('6030', '2100') and a.is_postable and a.is_active;
    if v_cost is null or v_goods is null then
      raise exception 'KX003';
    end if;
    v_entry := public.ledger_post_entry(v_period.company_id, v_month.last_day,
      'Kostoja e mallrave të shitura · ' || lpad(v_period.month::text, 2, '0') || '.' || v_period.year,
      jsonb_build_array(
        jsonb_build_object('account_id', v_cost, 'debit', v_sold::text),
        jsonb_build_object('account_id', v_goods, 'credit', v_sold::text)),
      'stock', v_id, null, null);
  end if;

  insert into public.stock_counts (id, company_id, period_id, entry_id, book, counted, sold, counted_by)
  values (v_id, v_period.company_id, v_period.id, v_entry, v_month.book, p_counted, v_sold, public.current_user_id());
  return v_id;
end;
$$;
alter function public.post_stock_count(uuid, numeric) owner to ledger_owner;
revoke all on function public.post_stock_count(uuid, numeric) from public, anon, service_role;
grant execute on function public.post_stock_count(uuid, numeric) to authenticated;
