-- Kontix #385: VAT without a code never stays out of the return unseen.
--
-- The VAT books read the lines with a VAT code. A line on "TVSH e zbritshme" or "TVSH e pagueshme" (the posting
-- accounts vat_input and vat_output) without one is VAT that no return shows. For a VAT-registered company:
--   KX031 (new) such a line is refused when it is posted, by every door into the journal.
--   KX032 (new) a code that doesn't fit the account (a purchase code on the sales VAT account), or a VAT line
--         with no taxable amount under the same code, which would put the VAT in the return without its base.
--   The check before filing lists the entries posted before this rule, and the month waits for them.
--
-- These entries need no code and are let through:
--   * VAT that is settled or paid: only VAT accounts and money accounts (group 26, or a bank account of the
--     company), with 4720 on the debit side and 4710 on the credit side. Paying ATK is 4720 D / bank K, a refund
--     is bank D / 4710 K, and setting one off against the other is 4720 D / 4710 K. A sale credits 4720 and a
--     purchase debits 4710, and both have an income, expense, stock or partner line, so neither passes as a payment.
--   * opening balances, which carry the VAT of the time before Kontix;
--   * a Storno, which repeats the lines of the entry it cancels, and a year's closing entry.

create function public.entry_vat_problem(p_entry_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entry  record;
  v_input  uuid;
  v_output uuid;
begin
  select e.company_id, e.source into v_entry
  from public.journal_entries e join public.companies c on c.id = e.company_id
  where e.id = p_entry_id and c.vat_registered and e.source not in ('opening', 'reversal', 'closing');
  if v_entry.company_id is null then
    return null;
  end if;
  select max(p.account_id::text) filter (where p.purpose = 'vat_input')::uuid,
         max(p.account_id::text) filter (where p.purpose = 'vat_output')::uuid
  into v_input, v_output
  from public.posting_accounts p where p.company_id = v_entry.company_id;

  if exists (select 1 from public.journal_lines l
             where l.entry_id = p_entry_id and l.account_id in (v_input, v_output) and l.vat_code_id is null) then
    -- Settled or paid: every line is VAT on its way out of the books, or money
    if exists (
         select 1 from public.journal_lines l
         join public.accounts a on a.id = l.account_id
         where l.entry_id = p_entry_id
           and not case
             when l.vat_code_id is not null then false
             when l.account_id = v_output then l.debit > 0
             when l.account_id = v_input then l.credit > 0
             else (a.type = 'asset' and a.code like '26%')
               or exists (select 1 from public.bank_accounts b
                          where b.company_id = v_entry.company_id and b.account_id = l.account_id) end) then
      return 'KX031';
    end if;
    return null;
  end if;

  if exists (
       select 1 from public.journal_lines l
       join public.vat_codes c on c.id = l.vat_code_id
       where l.entry_id = p_entry_id
         and ((l.account_id = v_output and (l.vat_role <> 'tax' or c.kind not in ('output', 'reverse_charge')))
           or (l.account_id = v_input and (l.vat_role <> 'tax' or c.kind not in ('input', 'import', 'reverse_charge')))
           -- A code without a rate (exempt, non-deductible) has no VAT box, so its VAT would be in no return
           or (l.account_id in (v_input, v_output) and coalesce(c.vat_rate_code, '') not in ('standard', 'reduced'))
           or (l.account_id in (v_input, v_output) and not exists (
                 select 1 from public.journal_lines b
                 where b.entry_id = l.entry_id and b.vat_code_id = l.vat_code_id and b.vat_role = 'base')))) then
    return 'KX032';
  end if;
  return null;
end;
$$;

-- One statement writes all the lines of an entry (ledger_post_entry), so the whole entry is there to check.
-- A trigger, like the VAT lock (KX013): it holds for every function that posts, also a later one.
create function public.reject_vat_without_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_problem text;
begin
  select x.problem into v_problem
  from (select public.entry_vat_problem(n.entry_id) as problem from (select distinct entry_id from new_lines) n) x
  where x.problem is not null
  limit 1;
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;
  return null;
end;
$$;

create trigger journal_lines_vat_code
  after insert on public.journal_lines
  referencing new table as new_lines
  for each statement execute function public.reject_vat_without_code();

-- ---------------------------------------------------------------------------
-- vat_entries_without_code: the month's entries posted before this rule, for the check before filing.
-- An entry that was reversed is settled: neither it nor its Storno has a code, so no book shows either.
-- ---------------------------------------------------------------------------
create function public.vat_entries_without_code(p_company_id uuid, p_period_id uuid)
returns table (entry_id uuid, entry_no text, entry_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.entry_no, e.entry_date
  from public.journal_entries e
  where e.company_id = p_company_id and e.period_id = p_period_id
    and exists (select 1 from public.journal_lines l
                join public.posting_accounts p on p.company_id = l.company_id and p.account_id = l.account_id
                  and p.purpose in ('vat_input', 'vat_output')
                where l.entry_id = e.id and l.vat_code_id is null)
    and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
    and public.entry_vat_problem(e.id) = 'KX031';
$$;

alter function public.entry_vat_problem(uuid) owner to ledger_owner;
alter function public.reject_vat_without_code() owner to ledger_owner;
alter function public.vat_entries_without_code(uuid, uuid) owner to ledger_owner;
revoke all on function public.entry_vat_problem(uuid) from public, anon, authenticated, service_role;
revoke all on function public.reject_vat_without_code() from public, anon, authenticated, service_role;
revoke all on function public.vat_entries_without_code(uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- period_checklist, from 20261218120000_close_year.sql: a month whose only VAT has no code needs its return
-- too, so it can't be sealed around the check. Only v_vat_required is new. The owner and the rights stay.
-- ---------------------------------------------------------------------------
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
  v_payroll        text;
  v_depreciation   text;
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

  -- The VAT return, when the month has VAT lines, or VAT without a code (#385), and the company is VAT-registered
  v_vat_required := coalesce((select c.vat_registered from public.companies c where c.id = v_period.company_id), false)
    and (exists (select 1 from public.journal_entries e
                 join public.journal_lines l on l.entry_id = e.id
                 where e.company_id = v_period.company_id and e.period_id = v_period.id and l.vat_code_id is not null)
      or exists (select 1 from public.vat_entries_without_code(v_period.company_id, v_period.id)));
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

  -- The month's own entries: payroll when somebody worked, depreciation when an asset wears out
  v_payroll := public.month_payroll(v_period.id);
  v_depreciation := public.month_depreciation(v_period.id);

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
    'payroll_required', v_payroll <> 'none',
    'payroll_posted', v_payroll = 'posted',
    'depreciation_required', v_depreciation <> 'none',
    'depreciation_posted', v_depreciation = 'posted',
    'ready', v_period.status = 'open' and v_earlier_open = 0 and v_open_drafts = 0
             and v_draft_invoices = 0 and v_balanced and v_chain_ok
             and (not v_vat_required or v_vat_filed) and jsonb_array_length(v_bank_issues) = 0
             and v_payroll <> 'missing' and v_depreciation <> 'missing');
end;
$$;
