-- Kontix #229 follow-up: the PDF of December after the year is closed.
--
-- close_year posts one closing entry on 31 December, so December's debit and credit in account_balances hold
-- it, and a year of 120,000.00 revenue with 10,000.00 in December printed December's revenue as -110,000.00.
-- export_pdf_data now also gives 'closed' for each account: what the month's closing entry moved, debit minus
-- credit, as year_account_amounts does for the annual statements. The worker leaves it out of the income
-- statement; debit, credit and the balances stay whole, so the trial balance and the balance sheet keep it.
--
-- export_pdf_data is that of 20261126160000_export_pdf.sql with that one field. create or replace keeps its
-- owner and its rights (kontix_worker only).

create or replace function public.export_pdf_data(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job     public.jobs;
  v_period  public.periods;
  v_company jsonb;
  v_data    jsonb;
begin
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.type = 'export_pdf' and j.status = 'running';
  if not found then
    raise exception 'KX006';
  end if;
  select jsonb_build_object('name', c.name, 'nui', c.nui, 'vat_number', c.vat_number) into v_company
  from public.companies c where c.id = v_job.company_id;

  if v_job.export_kind = 'reports' then
    select * into v_period from public.periods p where p.id = v_job.target_id and p.company_id = v_job.company_id;
    if not found then
      raise exception 'KX006';
    end if;
    select jsonb_build_object('kind', 'reports', 'company', v_company, 'year', v_period.year, 'month', v_period.month,
             'accounts', coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name_sq, 'type', a.type,
               'opening', x.opening::text, 'debit', x.debit::text, 'credit', x.credit::text,
               'closed', coalesce(c.closed, 0)::text) order by a.code), '[]'::jsonb))
      into v_data
    from public.accounts a
    cross join lateral (
      select coalesce(sum(b.debit - b.credit) filter (where p.id <> v_period.id), 0) as opening,
             coalesce(sum(b.debit) filter (where p.id = v_period.id), 0) as debit,
             coalesce(sum(b.credit) filter (where p.id = v_period.id), 0) as credit
      from public.account_balances b
      join public.periods p on p.id = b.period_id and p.company_id = b.company_id
      where b.account_id = a.id and b.company_id = a.company_id
        and (p.year < v_period.year or (p.year = v_period.year and p.month <= v_period.month))) x
    left join (
      select l.account_id, sum(l.debit - l.credit) as closed
      from public.journal_entries e
      join public.journal_lines l on l.entry_id = e.id and l.company_id = e.company_id
      where e.company_id = v_period.company_id and e.period_id = v_period.id and e.source = 'closing'
      group by l.account_id) c on c.account_id = a.id
    where a.company_id = v_job.company_id and (x.opening <> 0 or x.debit <> 0 or x.credit <> 0);
    return v_data;
  end if;

  select jsonb_build_object('kind', 'invoice', 'company', v_company,
           'invoice', jsonb_build_object('kind', i.kind, 'number', i.number, 'issue_date', i.issue_date,
             'due_date', i.due_date, 'net_total', i.net_total::text, 'vat_total', i.vat_total::text,
             'gross_total', i.gross_total::text),
           'partner', jsonb_build_object('name', p.name, 'nui', p.nui, 'vat_number', p.vat_number, 'address', p.address),
           'lines', coalesce((select jsonb_agg(jsonb_build_object('description', l.description,
               'quantity', l.quantity::text, 'unit_price', l.unit_price::text, 'vat_rate', r.rate::text,
               'net', l.net::text, 'vat', l.vat::text) order by l.line_no)
             from public.invoice_lines l left join public.vat_rates r on r.id = l.vat_rate_id
             where l.invoice_id = i.id and l.company_id = i.company_id), '[]'::jsonb))
    into v_data
  from public.invoices i
  join public.partners p on p.id = i.partner_id and p.company_id = i.company_id
  where i.id = v_job.target_id and i.company_id = v_job.company_id and i.status = 'posted';
  if v_data is null then
    raise exception 'KX006';
  end if;
  return v_data;
end;
$$;
