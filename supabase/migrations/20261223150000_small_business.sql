-- Kontix #392: the quarter of a small business. Two things ATK asks for every three months, from the 1st to the 15th of
-- the month after the quarter:
--
-- 1. The tax of a small business (form QS for a company, IS for an individual business), counted on the gross income
--    RECEIVED in the quarter, not on the profit: 3% of trade, transport and farming, 9% of services, professions and
--    crafts, at least 37.50 a quarter; nothing without income, but the form is still filed. An individual business
--    also pays the owner's pension: a third of the tax, at least 30% of the minimum wage.
--    Law 06/L-105, articles 6 and 38 (companies up to 30,000 a year); Law 05/L-028 (individual businesses up to
--    50,000), and ATK's seminar of February 2025, whose worked examples are the tests.
-- 2. The sales and purchase books of a business without VAT (small_sales_book, small_purchase_book).
--
-- A business over the limit, or one that chose real income, keeps tax_regime 'real' and sees nothing of part 1.
--
-- Errors: KX006 not the company's admin or accountant; KX007 a quarter that isn't over, a company that isn't small, or an
-- income without an answer; KX010 declared already; KX003 a missing account; KX004 / KX005 from ledger_post_entry.

alter table public.companies
  add column legal_form text not null default 'company' check (legal_form in ('company', 'individual'));
-- tax_regime has been there since the first migration as free text that nothing used. Only the empty ones are filled: any
-- other text stops the migration at the check, so nobody's words are lost.
update public.companies set tax_regime = 'real' where tax_regime is null;
alter table public.companies
  alter column tax_regime set default 'real',
  alter column tax_regime set not null,
  add constraint companies_tax_regime_check check (tax_regime in ('real', 'small'));
grant update (legal_form) on public.companies to authenticated; -- tax_regime has it already
grant select (legal_form, tax_regime) on public.companies to ledger_owner;

-- Rates and limits are configuration (AGENTS.md rule 6), with the date they are valid from.
create table public.small_business_rates (
  valid_from           date primary key,
  valid_to             date,
  trade_rate           numeric(6,3) not null check (trade_rate > 0 and trade_rate < 100),
  service_rate         numeric(6,3) not null check (service_rate > 0 and service_rate < 100),
  rent_rate            numeric(6,3) not null check (rent_rate > 0 and rent_rate < 100),            -- on the rent less the deduction
  rent_deduction       numeric(6,3) not null check (rent_deduction >= 0 and rent_deduction < 100),
  minimum              numeric(18,2) not null check (minimum >= 0),                               -- a quarter with income
  company_limit        numeric(18,2) not null check (company_limit > 0),                          -- income a year
  individual_limit     numeric(18,2) not null check (individual_limit > 0),
  pension_divisor      int not null check (pension_divisor > 0),                                  -- the pension is the tax / 3
  pension_minimum_rate numeric(6,3) not null check (pension_minimum_rate >= 0),                   -- of the monthly minimum wage
  check (valid_to is null or valid_to >= valid_from)
);
insert into public.small_business_rates values ('2020-01-01', null, 3, 9, 10, 10, 37.50, 30000, 50000, 3, 30);
alter table public.small_business_rates enable row level security;
revoke all on public.small_business_rates from anon, authenticated, service_role;
grant select on public.small_business_rates to authenticated, ledger_owner;
create policy "read rates" on public.small_business_rates for select to authenticated, ledger_owner using (true);

-- The minimum wage of the first half of 2026: government decision 10/273 raised it to 425 in January and 500 in July.
insert into public.payroll_rates (kind, valid_from, valid_to, amount) values ('minimum_wage', '2026-01-01', '2026-06-30', 425);

-- The cost of the profit tax, and what an owner takes out of an individual business: his own tax and pension aren't a
-- cost of the business. In new companies from the template, in the ones that exist from here.
insert into public.account_templates (code, name_sq, name_en, type) values
  ('3600', 'Tërheqjet e pronarit', 'Owner''s drawings', 'equity'),
  ('6900', 'Shpenzimi i tatimit në fitim', 'Profit tax expense', 'expense');
insert into public.accounts (company_id, code, name_sq, name_en, type)
select a.company_id, t.code, t.name_sq, t.name_en, t.type
from public.accounts a cross join public.account_templates t
where a.code = '4410' and t.code in ('3600', '6900')
on conflict (company_id, code) do nothing;

alter table public.journal_entries drop constraint journal_entries_source_check;
alter table public.journal_entries add constraint journal_entries_source_check
  check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening',
                    'closing', 'depreciation', 'payroll', 'payment', 'z_report', 'vat_case', 'stock', 'tax'));

-- ---------------------------------------------------------------------------
-- received_income: the income received between two days, without VAT, by where it comes from. Invoker rights.
--   products (7010), services (7020), other (the rest, without exchange gains)
--   debts    collected from a customer with no invoice behind it, so nobody knows what was sold
-- A sale paid at once counts on its day; an invoice counts when it is paid, each payment in the invoice's proportions.
-- A Storno of a sale counts on its own day; a reversed payment never happened.
-- ---------------------------------------------------------------------------
create function public.received_income(p_company_id uuid, p_from date, p_to date)
returns table (source text, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with acc as (
    select a.id, case when a.type = 'revenue' and a.code = '7010' then 'products'
                      when a.type = 'revenue' and a.code = '7020' then 'services'
                      when a.type = 'revenue' and a.code <> '7095' then 'other'
                      when a.code in ('2410', '2420', '2430') then 'receivable'
                      when a.type = 'asset' and a.code like '26%' then 'money' end as role
    from public.accounts a where a.company_id = p_company_id
  ), entries as (
    select e.id, e.reversal_of,
           coalesce(sum(l.debit - l.credit) filter (where acc.role = 'receivable'), 0) as receivable,
           coalesce(sum(l.debit - l.credit) filter (where acc.role = 'money'), 0) as money,
           count(*) filter (where acc.role in ('products', 'services', 'other')) as sales
    from public.journal_entries e
    join public.journal_lines l on l.entry_id = e.id join acc on acc.id = l.account_id and acc.role is not null
    where e.company_id = p_company_id and e.entry_date between p_from and p_to and e.source not in ('opening', 'closing')
    group by e.id
  ), direct as (
    select acc.role as source, sum((l.credit - l.debit) * case when x.receivable + x.money = 0 then (x.receivable = 0)::int
             else least(1, greatest(0, x.money / (x.receivable + x.money))) end) as amount
    from entries x join public.journal_lines l on l.entry_id = x.id
    join acc on acc.id = l.account_id and acc.role in ('products', 'services', 'other')
    group by acc.role
  ), paid as (
    select acc.role as source, sum((l.credit - l.debit) * p.amount / i.gross_total) as amount
    from public.invoice_payments p
    join public.invoices i on i.id = p.invoice_id and i.kind = 'sales' and i.gross_total > 0
    join public.journal_lines l on l.entry_id = i.entry_id
    join acc on acc.id = l.account_id and acc.role in ('products', 'services', 'other')
    where p.company_id = p_company_id and p.paid_on between p_from and p_to
      and not exists (select 1 from public.journal_entries r where r.reversal_of = p.entry_id)
    group by acc.role
  ), debts as (
    select 'debts' as source, sum(-x.receivable) as amount
    from entries x
    where x.sales = 0 and x.receivable <> 0 and x.money <> 0
      and not exists (select 1 from public.invoice_payments p where p.entry_id = x.id or p.entry_id = x.reversal_of)
  )
  select s.source, round(coalesce(sum(u.amount), 0), 2)::numeric(18,2)
  from (values ('products'), ('services'), ('other'), ('debts')) s (source)
  left join (select * from direct union all select * from paid union all select * from debts) u on u.source = s.source
  group by s.source;
$$;
revoke all on function public.received_income(uuid, date, date) from public, anon, service_role;
grant execute on function public.received_income(uuid, date, date) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- small_tax: the tax of a quarter, and the owner's pension of an individual business.
-- ---------------------------------------------------------------------------
create function public.small_tax(p_legal_form text, p_on date, p_trade numeric, p_services numeric, p_rent numeric)
returns table (tax numeric, pension numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with r as (
    select * from public.small_business_rates x
    where x.valid_from <= p_on and (x.valid_to is null or x.valid_to >= p_on) order by x.valid_from desc limit 1
  ), wage as (
    select w.amount from public.payroll_rates w
    where w.kind = 'minimum_wage' and w.valid_from <= p_on and (w.valid_to is null or w.valid_to >= p_on)
    order by w.valid_from desc limit 1
  ), business as (
    select case when p_trade + p_services > 0
      then greatest(round(p_trade * r.trade_rate / 100, 2) + round(p_services * r.service_rate / 100, 2), r.minimum) else 0 end as tax
    from r
  )
  select (business.tax + round(p_rent * (100 - r.rent_deduction) / 100 * r.rent_rate / 100, 2))::numeric(18,2),
         (case when p_legal_form = 'individual' and business.tax > 0
            then greatest(round(business.tax / r.pension_divisor, 2), round((select amount from wage) * r.pension_minimum_rate / 100, 2))
            else 0 end)::numeric(18,2)
  from r cross join business;
$$;
revoke all on function public.small_tax(text, date, numeric, numeric, numeric) from public, anon, service_role;
grant execute on function public.small_tax(text, date, numeric, numeric, numeric) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- quarter_returns: what was declared, append-only. A return whose entry is reversed doesn't count.
-- ---------------------------------------------------------------------------
create table public.quarter_returns (
  id           uuid primary key,
  company_id   uuid not null references public.companies (id),
  year         int not null check (year between 2000 and 2100),
  quarter      int not null check (quarter between 1 and 4),
  legal_form   text not null check (legal_form in ('company', 'individual')),
  received     numeric(18,2) not null,                      -- all the income of the quarter, as received_income gave it
  trade        numeric(18,2) not null check (trade >= 0),
  services     numeric(18,2) not null check (services >= 0),
  rent         numeric(18,2) not null check (rent >= 0),
  tax          numeric(18,2) not null check (tax >= 0),
  pension      numeric(18,2) not null check (pension >= 0),
  entry_id     uuid,                                        -- null when there is nothing to pay
  declared_by  uuid,  -- no foreign key, like audit_log
  created_at   timestamptz not null default clock_timestamp(),
  check ((entry_id is null) = (tax + pension = 0)),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);
create index quarter_returns_company_idx on public.quarter_returns (company_id, year, quarter);
create index quarter_returns_entry_idx on public.quarter_returns (entry_id);
create trigger quarter_returns_append_only before update or delete on public.quarter_returns
  for each row execute function public.reject_change();
create trigger quarter_returns_no_truncate before truncate on public.quarter_returns
  for each statement execute function public.reject_change();
alter table public.quarter_returns enable row level security;
revoke all on public.quarter_returns from anon, authenticated, service_role;
grant select on public.quarter_returns to authenticated;
create policy "read own companies" on public.quarter_returns
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.quarter_returns to ledger_owner;
create policy "ledger functions" on public.quarter_returns for all to ledger_owner using (true) with check (true);

-- The returns that count: the last one of each quarter that isn't reversed.
create function public.standing_quarter_returns(p_company_id uuid)
returns setof public.quarter_returns
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (q.year, q.quarter) q.* from public.quarter_returns q
  where q.company_id = p_company_id
    and not exists (select 1 from public.journal_entries r where r.reversal_of = q.entry_id)
  order by q.year, q.quarter, q.created_at desc;
$$;
revoke all on function public.standing_quarter_returns(uuid) from public, anon, service_role;
grant execute on function public.standing_quarter_returns(uuid) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- declare_quarter: computes the quarter again, posts what is to pay and keeps the return. p_activities says what each
-- income is, by its source: {"products": "trade", "services": "services", "other": "none"}. 'trade' is 3%, 'services' 9%,
-- 'rent' the tax on rent (companies), 'none' an income that isn't declared here. An income without an answer is refused.
-- The entry has the last day of the quarter, or today's date when that month is sealed.
-- ---------------------------------------------------------------------------
create function public.declare_quarter(p_company_id uuid, p_year int, p_quarter int, p_activities jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company record;
  v_first   date;
  v_last    date;
  v_today   date := (now() at time zone 'Europe/Belgrade')::date;
  v_row     record;
  v_choice  text;
  v_all     numeric := 0;
  v_trade   numeric := 0;
  v_serv    numeric := 0;
  v_rent    numeric := 0;
  v_due     record;
  v_id      uuid := gen_random_uuid();
  v_debit   uuid;
  v_credit  uuid;
  v_entry   uuid;
begin
  if coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_year is null or p_year not between 2000 and 2100 or p_quarter is null or p_quarter not between 1 and 4
     or p_activities is null or jsonb_typeof(p_activities) <> 'object' then
    raise exception 'KX007';
  end if;
  v_first := make_date(p_year, p_quarter * 3 - 2, 1);
  v_last := (v_first + interval '3 months - 1 day')::date;
  select c.legal_form, c.tax_regime into v_company from public.companies c where c.id = p_company_id;
  if v_company.tax_regime <> 'small' or v_today <= v_last then
    raise exception 'KX007';
  end if;
  -- Two returns of one company take turns
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || '/quarter', 0));
  if exists (select 1 from public.standing_quarter_returns(p_company_id) q
             where q.year = p_year and q.quarter = p_quarter and q.entry_id is not null) then
    raise exception 'KX010';
  end if;

  for v_row in select i.source, i.amount from public.received_income(p_company_id, v_first, v_last) i where i.amount <> 0 loop
    v_choice := p_activities ->> v_row.source;
    if v_choice is null or v_choice not in ('trade', 'services', 'rent', 'none')
       or (v_choice = 'rent' and v_company.legal_form <> 'company') then
      raise exception 'KX007';
    end if;
    v_all := v_all + v_row.amount;
    case v_choice
      when 'trade' then v_trade := v_trade + v_row.amount;
      when 'services' then v_serv := v_serv + v_row.amount;
      when 'rent' then v_rent := v_rent + v_row.amount;
      else null;
    end case;
  end loop;
  -- More was given back than sold: nothing to declare on that line
  v_trade := greatest(v_trade, 0);
  v_serv := greatest(v_serv, 0);
  v_rent := greatest(v_rent, 0);
  select t.tax, t.pension into v_due from public.small_tax(v_company.legal_form, v_last, v_trade, v_serv, v_rent) t;
  if v_due.tax is null or v_due.pension is null then
    raise exception 'KX003';
  end if;

  if v_due.tax + v_due.pension > 0 then
    select max(a.id::text) filter (where a.code = case v_company.legal_form when 'company' then '6900' else '3600' end)::uuid,
           max(a.id::text) filter (where a.code = '4410')::uuid
      into v_debit, v_credit
    from public.accounts a where a.company_id = p_company_id and a.code in ('3600', '4410', '6900') and a.is_postable and a.is_active;
    if v_debit is null or v_credit is null then
      raise exception 'KX003';
    end if;
    v_entry := public.ledger_post_entry(p_company_id,
      case when exists (select 1 from public.periods p where p.company_id = p_company_id and p.year = p_year
                          and p.month = p_quarter * 3 and p.status = 'open') then v_last else v_today end,
      'Tatimi tremujor · TM' || p_quarter || ' ' || p_year
        || case when v_due.pension > 0 then ' · tatimi ' || v_due.tax || ', pensioni ' || v_due.pension else '' end,
      jsonb_build_array(
        jsonb_build_object('account_id', v_debit, 'debit', (v_due.tax + v_due.pension)::text),
        jsonb_build_object('account_id', v_credit, 'credit', (v_due.tax + v_due.pension)::text)),
      'tax', v_id, null, null);
  end if;
  insert into public.quarter_returns (id, company_id, year, quarter, legal_form, received, trade, services, rent, tax, pension, entry_id, declared_by)
  values (v_id, p_company_id, p_year, p_quarter, v_company.legal_form, v_all, v_trade, v_serv, v_rent, v_due.tax, v_due.pension, v_entry,
          public.current_user_id());
  return v_id;
end;
$$;
alter function public.declare_quarter(uuid, int, int, jsonb) owner to ledger_owner;
revoke all on function public.declare_quarter(uuid, int, int, jsonb) from public, anon, service_role;
grant execute on function public.declare_quarter(uuid, int, int, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- The books of a business without VAT (notes/kosovo-rules.md, sections 3 and 4), by the date of the document.
-- Kontix can't tell a sale abroad or an import from a domestic one here: a business without VAT gives no VAT code. So
-- everything is in the domestic columns, and the screen says it.
--   sales      a = all sales
--   purchases  a = goods and materials (2100, 6010), b = other expenses, c = equipment and vehicles (12xx)
-- Not purchases: salaries, depreciation, the cost of goods sold, taxes, exchange losses, what an asset lost at its sale.
-- ---------------------------------------------------------------------------
create function public.small_sales_book(p_company_id uuid, p_from date, p_to date)
returns table (entry_id uuid, entry_date date, document_no text, partner_name text, partner_nui text, a numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.id, e.entry_date, coalesce(i.number, e.entry_no), p.name, p.nui, s.amount::numeric(18,2)
  from public.journal_entries e
  cross join lateral (
    select sum(l.credit - l.debit) as amount, max(l.partner_id::text)::uuid as partner_id
    from public.journal_lines l join public.accounts x on x.id = l.account_id
    where l.entry_id = e.id and x.type = 'revenue' and x.code <> '7095') s
  left join public.invoices i on i.entry_id = e.id
  left join public.partners p on p.id = coalesce(i.partner_id, s.partner_id)
  where e.company_id = p_company_id and e.entry_date between p_from and p_to and e.source not in ('opening', 'closing', 'depreciation')
    and s.amount <> 0;
$$;
create function public.small_purchase_book(p_company_id uuid, p_from date, p_to date)
returns table (entry_id uuid, entry_date date, document_no text, partner_name text, partner_nui text, a numeric, b numeric, c numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select e.id, e.entry_date, coalesce(i.number, e.entry_no), p.name, p.nui, s.a::numeric(18,2), s.b::numeric(18,2), s.c::numeric(18,2)
  from public.journal_entries e
  left join public.journal_entries o on o.id = e.reversal_of
  cross join lateral (
    select coalesce(sum(l.debit - l.credit) filter (where x.code in ('2100', '6010')), 0) as a,
           coalesce(sum(l.debit - l.credit) filter (where x.type = 'expense' and x.code not in ('6010', '6030', '6300', '6100', '6110', '6850', '6900')), 0) as b,
           coalesce(sum(l.debit - l.credit) filter (where x.type = 'asset' and x.code like '12%' and x.code not in ('1290', '1291')), 0) as c,
           max(l.partner_id::text)::uuid as partner_id
    from public.journal_lines l join public.accounts x on x.id = l.account_id where l.entry_id = e.id) s
  left join public.invoices i on i.entry_id = e.id
  left join public.partners p on p.id = coalesce(i.partner_id, s.partner_id)
  where e.company_id = p_company_id and e.entry_date between p_from and p_to
    and coalesce(o.source, e.source) in ('manual', 'invoice', 'bank', 'import', 'ai', 'vat_case')
    and (s.a <> 0 or s.b <> 0 or s.c <> 0);
$$;
revoke all on function public.small_sales_book(uuid, date, date) from public, anon, service_role;
revoke all on function public.small_purchase_book(uuid, date, date) from public, anon, service_role;
grant execute on function public.small_sales_book(uuid, date, date) to authenticated;
grant execute on function public.small_purchase_book(uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- pay_payroll_balance, from 20261223130000_rent_tax.sql, also pays the profit tax (4410).
-- create or replace keeps its owner and its rights.
-- ---------------------------------------------------------------------------
create or replace function public.pay_payroll_balance(
  p_company_id uuid,
  p_kind       text,
  p_amount     numeric,
  p_paid_on    date,
  p_method     text,
  p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_money   uuid;
  v_owed    numeric;
  v_amount  text;
begin
  perform public.check_balance_payment(p_company_id, p_amount, p_paid_on, p_method, p_request_id);
  if p_kind is null or p_kind not in ('wages', 'wage_tax', 'pension', 'rent_tax', 'income_tax') then
    raise exception 'KX007';
  end if;
  -- The accounts post_payroll, post_rent_tax and declare_quarter credit.
  select a.id into v_account from public.accounts a
  where a.company_id = p_company_id
    and a.code = case p_kind when 'wages' then '4110' when 'wage_tax' then '4210'
                             when 'rent_tax' then '4220' when 'income_tax' then '4410' else '4310' end;
  select p.account_id into v_money from public.posting_accounts p
  where p.company_id = p_company_id and p.purpose = p_method;
  if v_account is null or v_money is null then
    raise exception 'KX003';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || '/payroll/' || p_kind, 0));
  select sum(l.credit - l.debit) into v_owed from public.journal_lines l
  where l.company_id = p_company_id and l.account_id = v_account;
  if p_amount > coalesce(v_owed, 0) then
    raise exception 'KX007';
  end if;

  v_amount := round(p_amount, 2)::text;
  return public.ledger_post_entry(
    p_company_id, p_paid_on,
    case p_kind when 'wages' then 'Pagesë e pagave neto' when 'wage_tax' then 'Pagesë e tatimit në paga'
                when 'rent_tax' then 'Pagesë e tatimit në qira'
                when 'income_tax' then 'Pagesë e tatimit në fitim'
                else 'Pagesë e kontributeve pensionale' end,
    jsonb_build_array(
      jsonb_build_object('account_id', v_account, 'debit', v_amount),
      jsonb_build_object('account_id', v_money, 'credit', v_amount)),
    'payment', p_request_id, null, null);
end;
$$;
