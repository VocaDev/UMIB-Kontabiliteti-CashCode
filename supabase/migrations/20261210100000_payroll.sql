-- Kontix #215: Pagat, the simple monthly payroll (notes/product-spec.md job 2; post_payroll in
-- notes/database.md). The owner types each person's monthly gross; Kontix works out the employee's pension,
-- the wage tax, the net and the employer's pension, and posts one balanced entry per month through
-- ledger_post_entry (source 'payroll').
--
-- The rates are data with valid_from (payroll_rates), never constants: wage tax bands 0 / 8 / 10 % on the
-- monthly taxable pay (the gross minus the employee's pension), pension 5 % from the employee and 5 % from
-- the employer, and the minimum wage. They are confirmed with ATK before go-live (spec, open point 10).
-- Simple version: this company is each person's primary employer (the bands apply) and a month counts in
-- full. No part-month pay, no flat rate for a secondary employer, no health contribution yet.
--
-- Errors: KX006 not the company's admin or accountant, or not a period of the user's companies; KX010 the
-- month is posted already; KX004 the month is sealed; KX007 nobody to pay that month, a bad gross, or no
-- rates for the date; KX003 a payroll account is missing or switched off; KX001/KX005 from posting.

-- ---------------------------------------------------------------------------
-- payroll_rates: reference data, like vat_rates. A new law is a new set of rows with a later valid_from.
-- valid_from 2026-01-01 is the first year Kontix keeps; ATK applies these bands since the 2024 change.
-- ---------------------------------------------------------------------------
create table public.payroll_rates (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('wage_tax', 'pension_employee', 'pension_employer', 'minimum_wage')),
  valid_from  date not null,
  valid_to    date,
  from_amount numeric(18,2),  -- wage_tax: the band taxes the monthly taxable pay above this amount
  rate        numeric(6,3),   -- percent
  amount      numeric(18,2),  -- minimum_wage: the full-time monthly gross
  check (valid_to is null or valid_to >= valid_from),
  check (case kind
           when 'wage_tax' then from_amount >= 0 and rate between 0 and 100 and amount is null
           when 'minimum_wage' then amount > 0 and rate is null and from_amount is null
           else rate between 0 and 100 and from_amount is null and amount is null end),
  unique nulls not distinct (kind, valid_from, from_amount)
);

insert into public.payroll_rates (kind, valid_from, from_amount, rate, amount) values
  ('wage_tax',         '2026-01-01',   0,  0,   null),
  ('wage_tax',         '2026-01-01', 250,  8,   null),
  ('wage_tax',         '2026-01-01', 450, 10,   null),
  ('pension_employee', '2026-01-01', null, 5,   null),
  ('pension_employer', '2026-01-01', null, 5,   null),
  ('minimum_wage',     '2026-07-01', null, null, 500);

-- ---------------------------------------------------------------------------
-- employees: the admin and the accountant add them; someone who leaves gets an end date, never a delete.
-- ---------------------------------------------------------------------------
create table public.employees (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  name       text not null check (btrim(name) <> '' and length(name) <= 200),
  gross      numeric(18,2) not null check (gross > 0),
  start_date date not null,
  end_date   date,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  check (end_date is null or end_date >= start_date)
);
create index employees_company_idx on public.employees (company_id);

-- ---------------------------------------------------------------------------
-- payroll_runs and payroll_lines: what was posted, per month and per person. Append-only, like the journal.
-- ---------------------------------------------------------------------------
create table public.payroll_runs (
  id                     uuid primary key,
  company_id             uuid not null references public.companies (id),
  period_id              uuid not null,
  entry_id               uuid not null,
  gross_total            numeric(18,2) not null,
  employee_pension_total numeric(18,2) not null,
  wage_tax_total         numeric(18,2) not null,
  net_total              numeric(18,2) not null,
  employer_pension_total numeric(18,2) not null,
  posted_by              uuid,  -- no foreign key, like audit_log
  created_at             timestamptz not null default now(),
  unique (company_id, period_id),
  unique (id, company_id),
  check (gross_total > 0 and gross_total = employee_pension_total + wage_tax_total + net_total),
  foreign key (period_id, company_id) references public.periods (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);

create table public.payroll_lines (
  id               uuid primary key default gen_random_uuid(),
  run_id           uuid not null,
  company_id       uuid not null references public.companies (id),
  employee_id      uuid not null,
  name             text not null,
  gross            numeric(18,2) not null,
  employee_pension numeric(18,2) not null,
  wage_tax         numeric(18,2) not null,
  net              numeric(18,2) not null,
  employer_pension numeric(18,2) not null,
  unique (run_id, employee_id),
  check (gross > 0 and gross = employee_pension + wage_tax + net),
  foreign key (run_id, company_id) references public.payroll_runs (id, company_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id)
);

create trigger payroll_runs_append_only before update or delete on public.payroll_runs
  for each row execute function public.reject_change();
create trigger payroll_runs_no_truncate before truncate on public.payroll_runs
  for each statement execute function public.reject_change();
create trigger payroll_lines_append_only before update or delete on public.payroll_lines
  for each row execute function public.reject_change();
create trigger payroll_lines_no_truncate before truncate on public.payroll_lines
  for each statement execute function public.reject_change();

alter table public.payroll_rates enable row level security;
alter table public.employees enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payroll_lines enable row level security;
revoke all on public.payroll_rates, public.employees, public.payroll_runs, public.payroll_lines
  from anon, authenticated, service_role;

grant select on public.payroll_rates to authenticated, ledger_owner;
create policy "everyone reads payroll rates" on public.payroll_rates
  for select to authenticated, ledger_owner using (true);

grant select on public.employees, public.payroll_runs, public.payroll_lines to authenticated;
grant insert (company_id, name, gross, start_date, end_date), update (name, gross, start_date, end_date)
  on public.employees to authenticated;
create policy "read own companies" on public.employees
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "add as accountant" on public.employees
  for insert to authenticated with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "edit as accountant" on public.employees
  for update to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "read own companies" on public.payroll_runs
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.payroll_lines
  for select to authenticated using (public.company_role(company_id) is not null);

grant select on public.employees to ledger_owner;
grant select, insert on public.payroll_runs, public.payroll_lines to ledger_owner;
create policy "ledger functions" on public.employees for select to ledger_owner using (true);
create policy "ledger functions" on public.payroll_runs for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.payroll_lines for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- payroll_amounts(gross, date): one person's month with the rates valid on the date, half up to cents.
-- pension = gross × rate; taxable = gross − employee pension; tax = the sum over the bands; net = gross −
-- employee pension − tax. 800.00 gives 40.00, 47.00, 713.00 and 40.00 from the employer.
-- ---------------------------------------------------------------------------
create function public.payroll_amounts(p_gross numeric, p_on date)
returns table (employee_pension numeric, taxable numeric, wage_tax numeric, net numeric, employer_pension numeric)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_ee      numeric;
  v_er      numeric;
  v_band_on date;
  v_taxable numeric;
  v_tax     numeric;
begin
  if p_on is null or p_gross is null or p_gross <= 0 or p_gross <> round(p_gross, 2) then
    raise exception 'KX007';
  end if;
  select r.rate into v_ee from public.payroll_rates r where r.kind = 'pension_employee'
    and r.valid_from <= p_on and (r.valid_to is null or r.valid_to >= p_on) order by r.valid_from desc limit 1;
  select r.rate into v_er from public.payroll_rates r where r.kind = 'pension_employer'
    and r.valid_from <= p_on and (r.valid_to is null or r.valid_to >= p_on) order by r.valid_from desc limit 1;
  select max(r.valid_from) into v_band_on from public.payroll_rates r
    where r.kind = 'wage_tax' and r.valid_from <= p_on and (r.valid_to is null or r.valid_to >= p_on);
  if v_ee is null or v_er is null or v_band_on is null then
    raise exception 'KX007';
  end if;

  v_ee := round(p_gross * v_ee / 100, 2);
  v_er := round(p_gross * v_er / 100, 2);
  v_taxable := p_gross - v_ee;
  select coalesce(round(sum((least(v_taxable, coalesce(b.to_amount, v_taxable)) - b.from_amount) * b.rate / 100), 2), 0)
    into v_tax
  from (select r.from_amount, r.rate, lead(r.from_amount) over (order by r.from_amount) as to_amount
        from public.payroll_rates r where r.kind = 'wage_tax' and r.valid_from = v_band_on) b
  where v_taxable > b.from_amount;

  return query select v_ee, v_taxable, v_tax, p_gross - v_ee - v_tax, v_er;
end;
$$;

-- ---------------------------------------------------------------------------
-- payroll_preview(period): what the month's payroll is, for every member. Once posted it shows what was
-- posted (payroll_lines); before, the employees working that month with today's gross. Amounts are text.
-- payments: WM (wage tax) and CM (both pensions) in EDI by the 15th of the next month, and the net pay.
-- ---------------------------------------------------------------------------
create function public.payroll_preview(p_period_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_period public.periods;
  v_first  date;
  v_last   date;
  v_run    public.payroll_runs;
  v_min    numeric;
  v_people jsonb;
  v_due    date;
begin
  select * into v_period from public.periods p where p.id = p_period_id;
  if v_period.id is null or public.company_role(v_period.company_id) is null then
    raise exception 'KX006';
  end if;
  v_first := make_date(v_period.year, v_period.month, 1);
  v_last := (v_first + interval '1 month - 1 day')::date;
  v_due := (v_first + interval '1 month 14 days')::date;
  select r.amount into v_min from public.payroll_rates r where r.kind = 'minimum_wage'
    and r.valid_from <= v_last and (r.valid_to is null or r.valid_to >= v_last) order by r.valid_from desc limit 1;
  select * into v_run from public.payroll_runs r where r.period_id = v_period.id;

  if v_run.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('employee_id', l.employee_id, 'name', l.name, 'gross', l.gross::text,
             'employee_pension', l.employee_pension::text, 'wage_tax', l.wage_tax::text, 'net', l.net::text,
             'employer_pension', l.employer_pension::text, 'below_minimum', l.gross < coalesce(v_min, 0)) order by l.name, l.employee_id), '[]')
      into v_people from public.payroll_lines l where l.run_id = v_run.id;
  else
    select coalesce(jsonb_agg(jsonb_build_object('employee_id', e.id, 'name', e.name, 'gross', e.gross::text,
             'employee_pension', a.employee_pension::numeric(18,2)::text, 'wage_tax', a.wage_tax::numeric(18,2)::text,
             'net', a.net::numeric(18,2)::text, 'employer_pension', a.employer_pension::numeric(18,2)::text,
             'below_minimum', e.gross < coalesce(v_min, 0)) order by e.name, e.id), '[]')
      into v_people
    from public.employees e cross join lateral public.payroll_amounts(e.gross, v_last) a
    where e.company_id = v_period.company_id and e.start_date <= v_last and (e.end_date is null or e.end_date >= v_first);
  end if;

  return (
    select jsonb_build_object(
      'period_id', v_period.id, 'year', v_period.year, 'month', v_period.month, 'status', v_period.status,
      'run_id', v_run.id, 'entry_id', v_run.entry_id, 'minimum_wage', v_min::numeric(18,2)::text, 'employees', v_people,
      'totals', jsonb_build_object('gross', t.gross::numeric(18,2)::text, 'employee_pension', t.ee::numeric(18,2)::text,
        'wage_tax', t.tax::numeric(18,2)::text, 'net', t.net::numeric(18,2)::text, 'employer_pension', t.er::numeric(18,2)::text),
      'payments', jsonb_build_array(
        jsonb_build_object('kind', 'wm', 'amount', t.tax::numeric(18,2)::text, 'due', v_due),
        jsonb_build_object('kind', 'cm', 'amount', (t.ee + t.er)::numeric(18,2)::text, 'due', v_due),
        jsonb_build_object('kind', 'net', 'amount', t.net::numeric(18,2)::text, 'due', null)))
    from (select coalesce(sum((p ->> 'gross')::numeric), 0) as gross, coalesce(sum((p ->> 'employee_pension')::numeric), 0) as ee,
                 coalesce(sum((p ->> 'wage_tax')::numeric), 0) as tax, coalesce(sum((p ->> 'net')::numeric), 0) as net,
                 coalesce(sum((p ->> 'employer_pension')::numeric), 0) as er
          from jsonb_array_elements(v_people) p) t);
end;
$$;

-- ---------------------------------------------------------------------------
-- post_payroll(period): the admin or the accountant posts the month once, on its last day. The entry:
-- debit 6100 gross salaries and 6110 the employer's pension; credit 4110 the net pay, 4210 the wage tax
-- and 4310 both pensions. Returns the payroll_runs id.
-- ---------------------------------------------------------------------------
create function public.post_payroll(p_period_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period  public.periods;
  v_preview jsonb;
  v_totals  jsonb;
  v_acct    jsonb;
  v_lines   jsonb := '[]'::jsonb;
  v_run     uuid := gen_random_uuid();
  v_entry   uuid;
  v_line    record;
begin
  select * into v_period from public.periods p where p.id = p_period_id;
  if v_period.id is null or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if exists (select 1 from public.payroll_runs r where r.period_id = v_period.id) then
    raise exception 'KX010';
  end if;
  if v_period.status <> 'open' then
    raise exception 'KX004';
  end if;
  v_preview := public.payroll_preview(v_period.id);
  if jsonb_array_length(v_preview -> 'employees') = 0 then
    raise exception 'KX007';
  end if;
  v_totals := v_preview -> 'totals';

  select jsonb_object_agg(a.code, a.id) into v_acct from public.accounts a
  where a.company_id = v_period.company_id and a.code in ('6100', '6110', '4110', '4210', '4310') and a.is_postable and a.is_active;
  for v_line in
    select * from (values ('6100', v_totals ->> 'gross', '0'), ('6110', v_totals ->> 'employer_pension', '0'),
                          ('4110', '0', v_totals ->> 'net'), ('4210', '0', v_totals ->> 'wage_tax'),
                          ('4310', '0', ((v_totals ->> 'employee_pension')::numeric + (v_totals ->> 'employer_pension')::numeric)::numeric(18,2)::text))
                  as l (code, debit, credit)
  loop
    continue when v_line.debit::numeric = 0 and v_line.credit::numeric = 0;
    if v_acct ->> v_line.code is null then
      raise exception 'KX003';
    end if;
    v_lines := v_lines || jsonb_build_object('account_id', v_acct ->> v_line.code, 'debit', v_line.debit, 'credit', v_line.credit);
  end loop;

  v_entry := public.ledger_post_entry(v_period.company_id,
    (make_date(v_period.year, v_period.month, 1) + interval '1 month - 1 day')::date,
    'Pagat · ' || lpad(v_period.month::text, 2, '0') || '.' || v_period.year, v_lines, 'payroll', v_run);

  -- The unique month is the last word: of two runs at once, the second finds the first here, and its raise
  -- undoes its entry too.
  insert into public.payroll_runs (id, company_id, period_id, entry_id, gross_total, employee_pension_total,
                                   wage_tax_total, net_total, employer_pension_total, posted_by)
  values (v_run, v_period.company_id, v_period.id, v_entry, (v_totals ->> 'gross')::numeric, (v_totals ->> 'employee_pension')::numeric,
          (v_totals ->> 'wage_tax')::numeric, (v_totals ->> 'net')::numeric, (v_totals ->> 'employer_pension')::numeric,
          public.current_user_id())
  on conflict (company_id, period_id) do nothing;
  if not found then
    raise exception 'KX010';
  end if;
  insert into public.payroll_lines (run_id, company_id, employee_id, name, gross, employee_pension, wage_tax, net, employer_pension)
  select v_run, v_period.company_id, (p ->> 'employee_id')::uuid, p ->> 'name', (p ->> 'gross')::numeric,
         (p ->> 'employee_pension')::numeric, (p ->> 'wage_tax')::numeric, (p ->> 'net')::numeric, (p ->> 'employer_pension')::numeric
  from jsonb_array_elements(v_preview -> 'employees') p;
  return v_run;
end;
$$;

alter function public.post_payroll(uuid) owner to ledger_owner;
revoke all on function public.payroll_amounts(numeric, date), public.payroll_preview(uuid), public.post_payroll(uuid)
  from public, anon, service_role;
grant execute on function public.payroll_amounts(numeric, date), public.payroll_preview(uuid), public.post_payroll(uuid)
  to authenticated;
grant execute on function public.payroll_amounts(numeric, date), public.payroll_preview(uuid) to ledger_owner;
