-- Kontix #179: bank reconciliation with rule-based matching (architecture.md section 9).
-- suggest_bank_matches proposes, a person confirms with reconcile_bank_line, once per bank line.
-- A bank line reaches the books only here: it pays an open invoice (posted through ledger_post_entry),
-- links to an entry already on the bank account (nothing posted), or is posted against an account
-- (a bank charge, say). bank_reconciliation shows books + unreconciled = bank per bank account.

-- ---------------------------------------------------------------------------
-- bank_matches: one per reconciled bank line, append-only like the journal.
-- ---------------------------------------------------------------------------
create table public.bank_matches (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id),
  bank_line_id uuid not null references public.bank_lines (id),
  invoice_id   uuid,
  entry_id     uuid not null,  -- the payment entry posted here, or the existing entry it links to
  posted       boolean not null,  -- true when reconcile_bank_line posted entry_id
  amount       numeric(18,2) not null,
  accepted_by  uuid,  -- no foreign key, like audit_log: the record outlives a deleted user
  accepted_at  timestamptz not null default now(),
  unique (bank_line_id),
  foreign key (invoice_id, company_id) references public.invoices (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);
-- An entry pays one bank line only, even when two reconciles of it run at the same time.
create unique index bank_matches_entry_key on public.bank_matches (entry_id);

create trigger bank_matches_append_only
  before update or delete on public.bank_matches
  for each row execute function public.reject_change();
create trigger bank_matches_no_truncate
  before truncate on public.bank_matches
  for each statement execute function public.reject_change();

alter table public.bank_matches enable row level security;
revoke all on public.bank_matches from anon, authenticated, service_role;
grant select on public.bank_matches to authenticated;
grant select, insert on public.bank_matches to ledger_owner;
create policy "read own companies" on public.bank_matches
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "ledger reconciles" on public.bank_matches
  for all to ledger_owner using (true) with check (true);
grant select on public.bank_statements to ledger_owner;
create policy "ledger reads statements" on public.bank_statements
  for select to ledger_owner using (true);

-- ---------------------------------------------------------------------------
-- suggest_bank_matches: the rules, for the open lines of one bank account. Suggestions only.
--   1. The exact amount: an invoice's open amount (money in for a sale, out for a purchase), or a
--      line already posted on the bank's ledger account, not reversed and not linked yet.
--   2. The date: within 3 days of the entry's date; for an invoice, from its issue date to 3 days
--      after its due date (the issue date when it has none). Never before the issue date, as
--      reconcile_bank_line and record_payment refuse that.
--   3. Then the invoice number or the partner's NUI in the line's reference or counterparty makes the
--      suggestion 'safe'; without it, or when a line has more than one candidate, it is 'decide'.
-- ---------------------------------------------------------------------------
create function public.suggest_bank_matches(p_bank_account_id uuid)
returns table (bank_line_id uuid, booking_date date, amount numeric, reference text, grp text, kind text,
               invoice_id uuid, entry_id uuid, document_no text, partner_name text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_bank record;
begin
  select a.company_id, a.account_id into v_bank from public.bank_accounts a where a.id = p_bank_account_id;
  if v_bank.company_id is null or public.company_role(v_bank.company_id) is null then
    raise exception 'KX006';
  end if;

  return query
  with l as (
    select b.id, b.booking_date, b.amount, b.reference,
           lower(coalesce(b.reference, '') || ' ' || coalesce(b.counterparty, '')) as text
    from public.bank_lines b
    where b.bank_account_id = p_bank_account_id and b.status <> 'reconciled'
  ), c as (
    select l.id as line_id, 'invoice'::text as kind, o.invoice_id, null::uuid as entry_id, o.number as document_no,
           p.name as partner_name,
           case when position(lower(o.number) in l.text) > 0 then 'amount_date_reference'
                when p.nui is not null and position(p.nui in l.text) > 0 then 'amount_date_nui'
                else 'amount_date' end as reason
    from l
    join public.invoice_open_amounts o on o.company_id = v_bank.company_id and o.amount_open = abs(l.amount)
      and (l.amount > 0) = (o.kind = 'sales')
      and l.booking_date between o.issue_date and coalesce(o.due_date, o.issue_date) + 3
    join public.partners p on p.id = o.partner_id
    union all
    select l.id, 'entry', null, e.id, e.entry_no, p.name,
           case when p.nui is not null and position(p.nui in l.text) > 0 then 'amount_date_nui'
                else 'amount_date' end
    from l
    join public.journal_lines jl on jl.company_id = v_bank.company_id and jl.account_id = v_bank.account_id
      and jl.debit - jl.credit = l.amount
    join public.journal_entries e on e.id = jl.entry_id and abs(e.entry_date - l.booking_date) <= 3
      and e.reversal_of is null
      and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      and not exists (select 1 from public.bank_matches m where m.entry_id = e.id)
    left join public.partners p on p.id = jl.partner_id
  )
  select l.id, l.booking_date, l.amount, l.reference,
         case when c.reason <> 'amount_date' and count(*) over (partition by l.id) = 1 then 'safe' else 'decide' end,
         c.kind, c.invoice_id, c.entry_id, c.document_no, c.partner_name, c.reason
  from c join l on l.id = c.line_id
  order by l.booking_date, l.id, c.document_no;
end;
$$;

-- ---------------------------------------------------------------------------
-- reconcile_bank_line: a person confirms one match, with exactly one of an invoice, an entry or an
-- account. One transaction, once per line (KX010).
-- ---------------------------------------------------------------------------
create function public.reconcile_bank_line(
  p_bank_line_id uuid,
  p_invoice_id   uuid default null,
  p_entry_id     uuid default null,
  p_account_id   uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line   record;
  v_inv    record;
  v_bank   uuid;  -- the bank's ledger account
  v_main   uuid;
  v_open   numeric;
  v_amt    text;
  v_entry  uuid;
  v_posted boolean := true;
  v_user   uuid := public.current_user_id();
begin
  select b.*, a.account_id as bank_account into v_line
  from public.bank_lines b join public.bank_accounts a on a.id = b.bank_account_id
  where b.id = p_bank_line_id
  for update of b;
  if v_line.id is null or coalesce(public.company_role(v_line.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_line.status = 'reconciled' or exists (select 1 from public.bank_matches m where m.bank_line_id = v_line.id) then
    raise exception 'KX010';
  end if;
  if num_nonnulls(p_invoice_id, p_entry_id, p_account_id) <> 1 then
    raise exception 'KX007';
  end if;
  v_bank := v_line.bank_account;
  v_amt := abs(v_line.amount)::numeric(18,2)::text;

  if p_invoice_id is not null then
    -- Pays an open invoice: money in for a sale, out for a purchase, never more than is open.
    select i.* into v_inv from public.invoices i where i.id = p_invoice_id for update;
    if v_inv.id is null or v_inv.company_id <> v_line.company_id then
      raise exception 'KX006';
    end if;
    select o.amount_open into v_open from public.invoice_open_amounts o where o.invoice_id = v_inv.id;
    if v_open is null or abs(v_line.amount) > v_open or (v_line.amount > 0) <> (v_inv.kind = 'sales')
       or v_line.booking_date < v_inv.issue_date then
      raise exception 'KX007';
    end if;
    select p.account_id into v_main from public.posting_accounts p
    where p.company_id = v_line.company_id
      and p.purpose = case when v_inv.kind = 'sales' then 'receivables' else 'payables' end;
    if v_main is null then
      raise exception 'KX003';
    end if;
    v_entry := public.ledger_post_entry(v_line.company_id, v_line.booking_date,
      case when v_inv.kind = 'sales' then 'Arkëtim i ' else 'Pagesë e ' end || v_inv.number || ' · '
        || (select p.name from public.partners p where p.id = v_inv.partner_id) || ' (banka)',
      jsonb_build_array(
        jsonb_build_object('account_id', case when v_inv.kind = 'sales' then v_bank else v_main end,
                           'partner_id', v_inv.partner_id, 'debit', v_amt),
        jsonb_build_object('account_id', case when v_inv.kind = 'sales' then v_main else v_bank end,
                           'partner_id', v_inv.partner_id, 'credit', v_amt)),
      'bank', v_line.id, null, null);
    insert into public.invoice_payments (company_id, invoice_id, entry_id, amount, paid_on, method, request_id, created_by)
    values (v_line.company_id, v_inv.id, v_entry, abs(v_line.amount), v_line.booking_date, 'bank', v_line.id, v_user);

  elsif p_entry_id is not null then
    -- Links to an entry already on the bank account, with the same amount: nothing is posted. Not a
    -- reversed entry, and not a Storno: the two cancel out in the books.
    if not exists (select 1 from public.journal_entries e where e.id = p_entry_id and e.company_id = v_line.company_id) then
      raise exception 'KX006';
    end if;
    if exists (select 1 from public.bank_matches m where m.entry_id = p_entry_id) then
      raise exception 'KX010';
    end if;
    if not exists (select 1 from public.journal_lines jl
                   where jl.entry_id = p_entry_id and jl.account_id = v_bank and jl.debit - jl.credit = v_line.amount)
       or exists (select 1 from public.journal_entries r where r.reversal_of = p_entry_id)
       or exists (select 1 from public.journal_entries e where e.id = p_entry_id and e.reversal_of is not null) then
      raise exception 'KX007';
    end if;
    v_entry := p_entry_id;
    v_posted := false;

  else
    -- Posts the line against another account of the company, without VAT (ledger_post_entry checks
    -- it: KX003). The bank's own account would post bank against bank and change nothing.
    if p_account_id = v_bank then
      raise exception 'KX007';
    end if;
    v_entry := public.ledger_post_entry(v_line.company_id, v_line.booking_date,
      coalesce(v_line.reference, v_line.counterparty, 'Lëvizje bankare'),
      jsonb_build_array(
        jsonb_build_object('account_id', case when v_line.amount > 0 then v_bank else p_account_id end, 'debit', v_amt),
        jsonb_build_object('account_id', case when v_line.amount > 0 then p_account_id else v_bank end, 'credit', v_amt)),
      'bank', v_line.id, null, null);
  end if;

  -- Two reconciles of one entry at the same time: the second hits the unique index, KX010 too.
  begin
    insert into public.bank_matches (company_id, bank_line_id, invoice_id, entry_id, posted, amount, accepted_by)
    values (v_line.company_id, v_line.id, p_invoice_id, v_entry, v_posted, v_line.amount, v_user);
  exception when unique_violation then
    raise exception 'KX010';
  end;
  update public.bank_lines set status = 'reconciled' where id = v_line.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_line.company_id, v_user, 'user', 'reconcile', 'bank_lines', v_line.id,
    jsonb_build_object('invoice_id', p_invoice_id, 'entry_id', v_entry, 'account_id', p_account_id, 'posted', v_posted));

  return jsonb_build_object('bank_line_id', v_line.id, 'invoice_id', p_invoice_id, 'entry_id', v_entry,
    'posted', v_posted, 'amount', v_line.amount::numeric(18,2)::text);
end;
$$;

-- ---------------------------------------------------------------------------
-- bank_reconciliation: per bank account, books + unreconciled = bank. The bank is the closing
-- balance of the latest statement. security_invoker, so a reader sees only their own companies.
-- ---------------------------------------------------------------------------
create view public.bank_reconciliation with (security_invoker = true) as
select x.*, (x.statement_balance - x.books_balance - x.unreconciled)::numeric(18,2) as difference
from (
  select a.id as bank_account_id, a.company_id, a.bank_name, a.account_id,
         coalesce((select sum(b.debit - b.credit) from public.account_balances b
                   where b.company_id = a.company_id and b.account_id = a.account_id), 0)::numeric(18,2) as books_balance,
         coalesce((select sum(l.amount) from public.bank_lines l
                   where l.bank_account_id = a.id and l.status <> 'reconciled'), 0)::numeric(18,2) as unreconciled,
         (select count(*)::int from public.bank_lines l
          where l.bank_account_id = a.id and l.status <> 'reconciled') as unreconciled_lines,
         (select s.closing_balance from public.bank_statements s where s.bank_account_id = a.id
          order by s.to_date desc nulls last, s.created_at desc limit 1) as statement_balance
  from public.bank_accounts a) x;

revoke all on public.bank_reconciliation from anon, authenticated, service_role;
grant select on public.bank_reconciliation to authenticated;

-- ---------------------------------------------------------------------------
-- Owners and rights
-- ---------------------------------------------------------------------------
alter function public.suggest_bank_matches(uuid) owner to ledger_owner;
alter function public.reconcile_bank_line(uuid, uuid, uuid, uuid) owner to ledger_owner;
revoke all on function public.suggest_bank_matches(uuid) from public, anon, service_role;
revoke all on function public.reconcile_bank_line(uuid, uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.suggest_bank_matches(uuid) to authenticated;
grant execute on function public.reconcile_bank_line(uuid, uuid, uuid, uuid) to authenticated;
