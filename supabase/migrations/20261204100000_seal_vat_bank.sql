-- Kontix #178 follow-up (asked in #155, after the second review of #185): the close checklist also checks
-- the VAT return and the bank equation, as architecture.md section 8 lists them. seal_period refuses a
-- month whose checklist isn't ready (KX009), so it gets both rules with no change of its own.
--
-- VAT: a VAT-registered company needs the month's VAT return (vat_returns, #186) before it seals a month
-- that has VAT lines. A month without VAT lines needs none, so a company that starts in November doesn't
-- file ten nil returns first (months seal in order, KX008).
--
-- Bank: per bank account, the equation of section 9 as at the month's end, not today:
--   the bank on the month's last day (the latest statement that started by then: its opening balance
--   plus its own lines dated up to the month's end, so a statement that crosses the month counts too)
--   = books of the bank's ledger account through this month (account_balances)
--   + bank lines dated <= month end that are not reconciled.
-- A bank account with no statement started by the month's end has nothing to compare and doesn't block.

create or replace function public.period_checklist(p_period_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period         record;
  v_from           date;
  v_to             date;
  v_month_end      date;
  v_earlier_open   int;
  v_open_drafts    int;
  v_draft_invoices int;
  v_bal_debit      numeric;
  v_bal_credit     numeric;
  v_line_debit     numeric;
  v_line_credit    numeric;
  v_balanced       boolean;
  v_chain_ok       boolean;
  v_vat_required   boolean;
  v_vat_filed      boolean;
  v_bank_issues    jsonb;
begin
  select p.* into v_period from public.periods p where p.id = p_period_id;
  -- An unknown month and a month of another company look the same to the caller
  if v_period.id is null or public.company_role(v_period.company_id) is null then
    raise exception 'KX006';
  end if;
  v_from := make_date(v_period.year, v_period.month, 1);
  v_to := (v_from + interval '1 month')::date;
  v_month_end := v_to - 1;

  -- Months close in order
  select count(*) into v_earlier_open from public.periods p
  where p.company_id = v_period.company_id and p.status = 'open'
    and (p.year, p.month) < (v_period.year, v_period.month);

  -- Nothing waits to be posted in the month: no entry draft, no draft invoice
  select count(*) into v_open_drafts from public.entry_drafts d
  where d.company_id = v_period.company_id and d.status = 'draft'
    and d.entry_date >= v_from and d.entry_date < v_to;
  select count(*) into v_draft_invoices from public.invoices i
  where i.company_id = v_period.company_id and i.status = 'draft'
    and i.issue_date >= v_from and i.issue_date < v_to;

  -- The trial balance of the month: debit = credit, and the stored balances equal the journal lines
  select coalesce(sum(b.debit), 0), coalesce(sum(b.credit), 0) into v_bal_debit, v_bal_credit
  from public.account_balances b
  where b.company_id = v_period.company_id and b.period_id = v_period.id;
  select coalesce(sum(l.debit), 0), coalesce(sum(l.credit), 0) into v_line_debit, v_line_credit
  from public.journal_entries e
  join public.journal_lines l on l.entry_id = e.id
  where e.company_id = v_period.company_id and e.period_id = v_period.id;
  v_balanced := v_bal_debit = v_bal_credit and v_bal_debit = v_line_debit and v_bal_credit = v_line_credit;

  -- The hash chain is whole
  v_chain_ok := public.verify_chain(v_period.company_id) is null;

  -- The VAT return, when the month has VAT lines and the company is VAT-registered
  v_vat_required := coalesce((select c.vat_registered from public.companies c where c.id = v_period.company_id), false)
    and exists (select 1 from public.journal_entries e
                join public.journal_lines l on l.entry_id = e.id
                where e.company_id = v_period.company_id and e.period_id = v_period.id and l.vat_code_id is not null);
  v_vat_filed := exists (select 1 from public.vat_returns r
                         where r.company_id = v_period.company_id and r.period_id = v_period.id);

  -- The bank equation as at the month's end, per bank account with a statement up to then
  select coalesce(jsonb_agg(jsonb_build_object(
           'bank_account_id', x.id, 'bank_name', x.bank_name, 'statement_balance', x.statement_balance::numeric(18,2)::text,
           'books_balance', x.books::numeric(18,2)::text, 'unreconciled', x.unreconciled::numeric(18,2)::text,
           'difference', (x.statement_balance - x.books - x.unreconciled)::numeric(18,2)::text) order by x.bank_name, x.id), '[]'::jsonb)
  into v_bank_issues
  from (
    -- The bank on the month's last day: the opening balance of the latest statement that started by then,
    -- plus that statement's own lines dated up to the month's end. A statement that runs past the month's
    -- end (16 Oct - 15 Nov) counts only its October lines; one that ends in the month gives its closing balance.
    select a.id, a.bank_name,
           s.opening_balance + coalesce((select sum(sl.amount) from public.bank_lines sl
                                         where sl.statement_id = s.id and sl.booking_date <= v_month_end), 0) as statement_balance,
           coalesce((select sum(b.debit - b.credit) from public.account_balances b
                     join public.periods p on p.id = b.period_id
                     where b.company_id = a.company_id and b.account_id = a.account_id
                       and (p.year, p.month) <= (v_period.year, v_period.month)), 0) as books,
           coalesce((select sum(l.amount) from public.bank_lines l
                     where l.bank_account_id = a.id and l.booking_date <= v_month_end
                       and l.status <> 'reconciled'), 0) as unreconciled
    from public.bank_accounts a
    join lateral (select st.id, st.opening_balance from public.bank_statements st
                  where st.bank_account_id = a.id and coalesce(st.from_date, st.to_date) <= v_month_end
                  order by coalesce(st.from_date, st.to_date) desc, st.created_at desc limit 1) s on true
    where a.company_id = v_period.company_id
  ) x
  where x.statement_balance - x.books - x.unreconciled <> 0;

  return jsonb_build_object(
    'period_id', v_period.id,
    'year', v_period.year,
    'month', v_period.month,
    'status', v_period.status,
    'earlier_open', v_earlier_open,
    'open_drafts', v_open_drafts,
    'draft_invoices', v_draft_invoices,
    'debit', v_bal_debit::numeric(18,2)::text,
    'credit', v_bal_credit::numeric(18,2)::text,
    'trial_balance_ok', v_balanced,
    'chain_ok', v_chain_ok,
    'vat_required', v_vat_required,
    'vat_filed', v_vat_filed,
    'bank_ok', jsonb_array_length(v_bank_issues) = 0,
    'bank_issues', v_bank_issues,
    'ready', v_period.status = 'open' and v_earlier_open = 0 and v_open_drafts = 0
             and v_draft_invoices = 0 and v_balanced and v_chain_ok
             and (not v_vat_required or v_vat_filed) and jsonb_array_length(v_bank_issues) = 0);
end;
$$;

-- create or replace keeps the owner and the rights; they are restated so this file reads on its own.
alter function public.period_checklist(uuid) owner to ledger_owner;
revoke all on function public.period_checklist(uuid) from public, anon, service_role;
grant execute on function public.period_checklist(uuid) to authenticated;
