-- Kontix #215 follow-up (found in the review of #286): a month whose payroll entry was reversed can be posted
-- again. payroll_runs had one row per month, so after a Storno the preview still showed the old run and
-- post_payroll refused the month for good (KX010), with the salaries missing from the books.
--
-- Now a run whose entry was reversed counts as not posted, as depreciation does (20261217120000_fixed_assets.sql).
-- The old run stays: payroll_runs is append-only, and it is what the reversed entry came from.
-- payroll_preview and post_payroll are those of 20261210100000_payroll.sql with that one rule.

alter table public.payroll_runs drop constraint payroll_runs_company_id_period_id_key;
create index payroll_runs_period_idx on public.payroll_runs (period_id);

create or replace function public.payroll_preview(p_period_id uuid)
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
  select r.* into v_run from public.payroll_runs r where r.period_id = v_period.id
    and not exists (select 1 from public.journal_entries x where x.reversal_of = r.entry_id);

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

create or replace function public.post_payroll(p_period_id uuid)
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
  if exists (select 1 from public.payroll_runs r where r.period_id = v_period.id
               and not exists (select 1 from public.journal_entries x where x.reversal_of = r.entry_id)) then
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

  -- ledger_post_entry holds the company's chain-head lock until the end of the transaction, so of two runs at
  -- once the second gets here after the first is committed: it finds it, and its raise undoes its entry too.
  if exists (select 1 from public.payroll_runs r where r.period_id = v_period.id
               and not exists (select 1 from public.journal_entries x where x.reversal_of = r.entry_id)) then
    raise exception 'KX010';
  end if;
  insert into public.payroll_runs (id, company_id, period_id, entry_id, gross_total, employee_pension_total,
                                   wage_tax_total, net_total, employer_pension_total, posted_by)
  values (v_run, v_period.company_id, v_period.id, v_entry, (v_totals ->> 'gross')::numeric, (v_totals ->> 'employee_pension')::numeric,
          (v_totals ->> 'wage_tax')::numeric, (v_totals ->> 'net')::numeric, (v_totals ->> 'employer_pension')::numeric,
          public.current_user_id());
  insert into public.payroll_lines (run_id, company_id, employee_id, name, gross, employee_pension, wage_tax, net, employer_pension)
  select v_run, v_period.company_id, (p ->> 'employee_id')::uuid, p ->> 'name', (p ->> 'gross')::numeric,
         (p ->> 'employee_pension')::numeric, (p ->> 'wage_tax')::numeric, (p ->> 'net')::numeric, (p ->> 'employer_pension')::numeric
  from jsonb_array_elements(v_preview -> 'employees') p;
  return v_run;
end;
$$;

-- create or replace keeps the owners and the rights of 20261210100000_payroll.sql.
