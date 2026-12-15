-- Kontix #214, "Paguaj" for what is owed without an invoice (TeamLead answer on #214, 8 Dec).
-- An AI bill approved with "Po" posts to 4010 (payables) with its supplier, but it has no invoice row,
-- so record_payment can't pay it. pay_supplier_balance pays that part of a supplier's 4010 balance:
-- the balance minus what the supplier's open purchase invoices still cover, so invoices stay in step
-- and are still paid with record_payment. With no partner it pays the "Pa furnitor" amount: the 4010
-- lines that have no supplier (old AI bills).
--
-- One entry through ledger_post_entry, source 'payment' with the request id as source_id:
--   debit 4010 (with the partner), credit bank or cash (posting_accounts 'bank' / 'cash').
-- Errors: KX006 not the company's admin or accountant, or a partner of another company;
-- KX007 a bad amount, method, date or request id, or more than the part no invoice covers;
-- KX003 a missing posting account; KX010 the same request again (checked first, and again by the
-- ledger's unique index for two at the same moment);
-- KX005 / KX004 no open month for the date or a sealed one (ledger_post_entry).
-- supplier_unbilled_balances gives the same amounts to the screen, so it shows exactly what can be paid.

-- ---------------------------------------------------------------------------
-- supplier_unbilled_balances: per supplier (null = no supplier), what is owed on 4010 that no open
-- purchase invoice covers. Invoker rights, so a reader sees only what row security shows them.
-- ---------------------------------------------------------------------------
create function public.supplier_unbilled_balances(p_company_id uuid)
returns table (partner_id uuid, amount numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with owed as (
    select l.partner_id, sum(l.credit - l.debit) as balance
    from public.journal_lines l
    join public.posting_accounts p on p.company_id = l.company_id and p.purpose = 'payables' and p.account_id = l.account_id
    where l.company_id = p_company_id
    group by l.partner_id
  ), billed as (
    select o.partner_id, sum(o.amount_open) as open
    from public.invoice_open_amounts o
    where o.company_id = p_company_id and o.kind = 'purchase'
    group by o.partner_id
  )
  select w.partner_id, (w.balance - coalesce(b.open, 0))::numeric(18,2)
  from owed w left join billed b on b.partner_id = w.partner_id
  where w.balance - coalesce(b.open, 0) > 0;
$$;

revoke all on function public.supplier_unbilled_balances(uuid) from public, anon, service_role;
grant execute on function public.supplier_unbilled_balances(uuid) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- pay_supplier_balance
-- ---------------------------------------------------------------------------

create function public.pay_supplier_balance(
  p_company_id uuid,
  p_partner_id uuid,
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
  v_name      text;
  v_payables  uuid;
  v_money     uuid;
  v_unbilled  numeric;
  v_amount    text;
begin
  if p_company_id is null or coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_partner_id is not null then
    select p.name into v_name from public.partners p where p.id = p_partner_id and p.company_id = p_company_id;
    if v_name is null then
      raise exception 'KX006';
    end if;
  end if;
  -- A retry of a posted payment says so (KX010) before the cap, which that payment already lowered.
  if p_request_id is not null and exists (
       select 1 from public.journal_entries e
       where e.company_id = p_company_id and e.source = 'payment' and e.source_id = p_request_id) then
    raise exception 'KX010';
  end if;
  if p_method is null or p_method not in ('bank', 'cash') then
    raise exception 'KX007';
  end if;
  -- An amount above 0 with at most 2 decimals, as in record_payment: NaN equals itself in PostgreSQL and
  -- Infinity is above 10^16, so both are caught. A missing request id can't be checked for a repeat.
  if p_request_id is null or p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0
     or p_amount >= 10000000000000000 or p_amount <> round(p_amount, 2) or p_paid_on is null then
    raise exception 'KX007';
  end if;

  select p.account_id into v_payables from public.posting_accounts p
  where p.company_id = p_company_id and p.purpose = 'payables';
  select p.account_id into v_money from public.posting_accounts p
  where p.company_id = p_company_id and p.purpose = p_method;
  if v_payables is null or v_money is null then
    raise exception 'KX003';
  end if;

  -- Two payments of one supplier take turns, so together they can't pay more than is owed.
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || '/' || coalesce(p_partner_id::text, '-'), 0));

  -- What the supplier is owed on 4010 that no open purchase invoice covers.
  select coalesce(sum(u.amount), 0) into v_unbilled from public.supplier_unbilled_balances(p_company_id) u
  where u.partner_id is not distinct from p_partner_id;
  if p_amount > v_unbilled then
    raise exception 'KX007';
  end if;

  v_amount := round(p_amount, 2)::text;
  return public.ledger_post_entry(
    p_company_id, p_paid_on,
    case when p_partner_id is null then 'Pagesë pa furnitor' else 'Pagesë e borxhit · ' || v_name end,
    jsonb_build_array(
      jsonb_build_object('account_id', v_payables, 'partner_id', p_partner_id, 'debit', v_amount),
      jsonb_build_object('account_id', v_money, 'partner_id', p_partner_id, 'credit', v_amount)),
    'payment', p_request_id, null, null);
end;
$$;

alter function public.pay_supplier_balance(uuid, uuid, numeric, date, text, uuid) owner to ledger_owner;
revoke all on function public.pay_supplier_balance(uuid, uuid, numeric, date, text, uuid) from public, anon, service_role;
grant execute on function public.pay_supplier_balance(uuid, uuid, numeric, date, text, uuid) to authenticated;
