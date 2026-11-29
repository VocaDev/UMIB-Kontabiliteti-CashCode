-- Kontix #155, part 2: payments close invoices. record_payment posts a customer collection or a
-- supplier payment against a posted invoice, partial payments allowed, never more than is open.
-- A payment or an invoice reversed with Storno is left out of what is paid or open.
-- invoice_open_amounts computes what is still open; it is never stored. Signatures agreed in #155.

-- A payment's journal entry has its own source; source_id is the caller's request id.
alter table public.journal_entries drop constraint journal_entries_source_check;
alter table public.journal_entries add constraint journal_entries_source_check
  check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening',
                    'closing', 'depreciation', 'payroll', 'payment'));

-- ---------------------------------------------------------------------------
-- invoice_payments: one row per payment, append-only like the journal.
-- ---------------------------------------------------------------------------
create table public.invoice_payments (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  invoice_id uuid not null,
  entry_id   uuid not null,
  amount     numeric(18,2) not null check (amount > 0),
  paid_on    date not null,
  method     text not null check (method in ('bank', 'cash')),
  request_id uuid not null,
  created_by uuid,  -- no foreign key, like audit_log: the record outlives a deleted user
  created_at timestamptz not null default now(),
  unique (company_id, request_id),
  foreign key (invoice_id, company_id) references public.invoices (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);

create index invoice_payments_invoice_idx on public.invoice_payments (company_id, invoice_id);

create trigger invoice_payments_append_only
  before update or delete on public.invoice_payments
  for each row execute function public.reject_change();
create trigger invoice_payments_no_truncate
  before truncate on public.invoice_payments
  for each statement execute function public.reject_change();

alter table public.invoice_payments enable row level security;
revoke all on public.invoice_payments from anon, authenticated, service_role;
grant select on public.invoice_payments to authenticated;
grant select, insert on public.invoice_payments to ledger_owner;
create policy "read own companies" on public.invoice_payments
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "ledger records payments" on public.invoice_payments
  for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- invoice_open_amounts: what is still open on each posted invoice, computed, never stored.
-- security_invoker, so it shows only what the reader's RLS shows. A payment whose entry was reversed
-- (Storno) no longer counts: the ledger shows the receivable or payable open again, and so does this.
-- An invoice whose entry was reversed is cancelled: it isn't listed, as record_payment finds nothing open.
-- ---------------------------------------------------------------------------
create view public.invoice_open_amounts with (security_invoker = true) as
select i.id as invoice_id, i.company_id, i.kind, i.partner_id, i.number, i.issue_date, i.due_date,
       i.gross_total,
       coalesce(sum(p.amount), 0)::numeric(18,2) as amount_paid,
       (i.gross_total - coalesce(sum(p.amount), 0))::numeric(18,2) as amount_open
from public.invoices i
left join public.invoice_payments p on p.invoice_id = i.id and p.company_id = i.company_id
  and not exists (select 1 from public.journal_entries r where r.reversal_of = p.entry_id)
where i.status = 'posted'
  and not exists (select 1 from public.journal_entries r where r.reversal_of = i.entry_id)
group by i.id;

revoke all on public.invoice_open_amounts from anon, authenticated, service_role;
grant select on public.invoice_open_amounts to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- record_payment
-- ---------------------------------------------------------------------------
create function public.record_payment(
  p_invoice_id uuid,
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
  v_inv      record;
  v_sales    boolean;
  v_open     numeric;
  v_money    uuid;  -- bank or cash
  v_main     uuid;  -- receivables for a sale, payables for a purchase
  v_amount   text;
  v_entry_id uuid;
begin
  -- The invoice, locked, so two payments of one invoice take turns and can't pay more than is open.
  select i.* into v_inv from public.invoices i where i.id = p_invoice_id for update;
  if v_inv.id is null or coalesce(public.company_role(v_inv.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_request_id is not null and exists (
       select 1 from public.invoice_payments p where p.company_id = v_inv.company_id and p.request_id = p_request_id) then
    raise exception 'KX010';
  end if;
  if p_method is null or p_method not in ('bank', 'cash') then
    raise exception 'KX007';
  end if;
  -- An amount above 0 with at most 2 decimals. NaN equals itself in PostgreSQL, and Infinity is
  -- above 10^16, so both are caught here. A missing request id can't be checked for a repeat.
  if p_request_id is null or p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0
     or p_amount >= 10000000000000000 or p_amount <> round(p_amount, 2)
     or p_paid_on is null or p_paid_on < v_inv.issue_date then
    raise exception 'KX007';
  end if;

  -- Only a posted invoice whose entry wasn't reversed has an open amount; a draft's is 0, and so is a
  -- reversed (cancelled) invoice's. A reversed payment counts as unpaid again, as in invoice_open_amounts.
  v_sales := v_inv.kind = 'sales';
  v_open := case when v_inv.status = 'posted'
                  and not exists (select 1 from public.journal_entries r where r.reversal_of = v_inv.entry_id)
                 then v_inv.gross_total - coalesce((
    select sum(p.amount) from public.invoice_payments p
    where p.company_id = v_inv.company_id and p.invoice_id = v_inv.id
      and not exists (select 1 from public.journal_entries r where r.reversal_of = p.entry_id)), 0) else 0 end;
  if p_amount > v_open then
    raise exception 'KX007';
  end if;

  select p.account_id into v_money from public.posting_accounts p
  where p.company_id = v_inv.company_id and p.purpose = p_method;
  select p.account_id into v_main from public.posting_accounts p
  where p.company_id = v_inv.company_id and p.purpose = case when v_sales then 'receivables' else 'payables' end;
  if v_money is null or v_main is null then
    raise exception 'KX003';
  end if;

  -- A collection: bank or cash in, the receivable down. A payment: the payable down, bank or cash out.
  v_amount := round(p_amount, 2)::text;
  v_entry_id := public.ledger_post_entry(
    v_inv.company_id, p_paid_on,
    case when v_sales then 'Arkëtim i ' else 'Pagesë e ' end || v_inv.number || ' · '
      || (select p.name from public.partners p where p.id = v_inv.partner_id),
    jsonb_build_array(
      jsonb_build_object('account_id', case when v_sales then v_money else v_main end,
                         'partner_id', v_inv.partner_id, 'debit', v_amount),
      jsonb_build_object('account_id', case when v_sales then v_main else v_money end,
                         'partner_id', v_inv.partner_id, 'credit', v_amount)),
    'payment', p_request_id, null, null);

  insert into public.invoice_payments (company_id, invoice_id, entry_id, amount, paid_on, method, request_id, created_by)
  values (v_inv.company_id, v_inv.id, v_entry_id, p_amount, p_paid_on, p_method, p_request_id, public.current_user_id());

  return v_entry_id;
end;
$$;

alter function public.record_payment(uuid, numeric, date, text, uuid) owner to ledger_owner;
revoke all on function public.record_payment(uuid, numeric, date, text, uuid) from public, anon, service_role;
grant execute on function public.record_payment(uuid, numeric, date, text, uuid) to authenticated;
