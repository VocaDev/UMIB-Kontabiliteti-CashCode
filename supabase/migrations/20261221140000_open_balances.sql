-- Kontix #219: the cards "Kush ju detyrohet" and "Çka keni për të paguar" add up to the ledger accounts, and
-- what is on them without an invoice can be settled from the list.
--
-- open_partner_balances: per account and partner (null = no partner), what is owed today on the customer and
--   supplier accounts, how much of it came with the opening balances, and how much its open invoices cover.
--   Invoker rights, so a reader sees only what row security shows them.
-- collect_customer_balance: the customer side of pay_supplier_balance (20261213100000): it collects the part of
--   a customer's balance that no open sales invoice covers, for example a debt from before Kontix. Debit bank or
--   cash, credit receivables. With no partner it collects the balance that has no customer on its lines.
-- pay_payroll_balance: pays the net wages (4110), the wage tax (4210) or the pension contributions (4310) that
--   post_payroll booked. Debit that account, credit bank or cash.
-- Both post one entry through ledger_post_entry, source 'payment' with the request id as source_id, and give the
-- codes of pay_supplier_balance: KX006 not the company's admin or accountant, or a partner of another company;
-- KX007 a bad kind, amount, method, date or request id, or more than is owed; KX003 a missing account; KX010 the
-- same request again; KX005 / KX004 no month for the date or a sealed one.

create function public.open_partner_balances(p_company_id uuid)
returns table (side text, account_id uuid, partner_id uuid, opening numeric, balance numeric, invoiced numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with a as (
    select x.id, case when x.type = 'asset' then 'receivable' else 'payable' end as side, p.purpose is not null as main
    from public.accounts x
    left join public.posting_accounts p on p.company_id = x.company_id and p.account_id = x.id
      and p.purpose in ('receivables', 'payables')
    where x.company_id = p_company_id and (p.purpose is not null or x.code in ('2410', '2420', '2430', '4010', '4020'))
  ), owed as (
    select a.side, a.id, a.main, l.partner_id,
           sum(case when a.side = 'receivable' then l.debit - l.credit else l.credit - l.debit end) as balance,
           sum(case when e.source <> 'opening' then 0
                    when a.side = 'receivable' then l.debit - l.credit else l.credit - l.debit end) as opening
    from a
    join public.journal_lines l on l.company_id = p_company_id and l.account_id = a.id
    join public.journal_entries e on e.id = l.entry_id
    group by a.side, a.id, a.main, l.partner_id
  ), billed as (
    select case when o.kind = 'sales' then 'receivable' else 'payable' end as side, o.partner_id, sum(o.amount_open) as open
    from public.invoice_open_amounts o
    where o.company_id = p_company_id
    group by 1, 2
  )
  select w.side, w.id, w.partner_id, w.opening::numeric(18,2), w.balance::numeric(18,2), coalesce(b.open, 0)::numeric(18,2)
  from owed w left join billed b on w.main and b.side = w.side and b.partner_id = w.partner_id
  where w.balance <> 0 or coalesce(b.open, 0) <> 0;
$$;

revoke all on function public.open_partner_balances(uuid) from public, anon, service_role;
grant execute on function public.open_partner_balances(uuid) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- What both payments check and post, so they can't differ. Only ledger_owner's functions call it.
-- ---------------------------------------------------------------------------
create function public.check_balance_payment(
  p_company_id uuid, p_amount numeric, p_paid_on date, p_method text, p_request_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_company_id is null or coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  -- A retry of a posted payment says so (KX010) before the cap, which that payment already lowered.
  if p_request_id is not null and exists (
       select 1 from public.journal_entries e
       where e.company_id = p_company_id and e.source = 'payment' and e.source_id = p_request_id) then
    raise exception 'KX010';
  end if;
  -- An amount above 0 with at most 2 decimals: NaN equals itself in PostgreSQL and Infinity is above 10^16.
  if p_method is null or p_method not in ('bank', 'cash') or p_request_id is null or p_paid_on is null
     or p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0
     or p_amount >= 10000000000000000 or p_amount <> round(p_amount, 2) then
    raise exception 'KX007';
  end if;
end;
$$;

alter function public.check_balance_payment(uuid, numeric, date, text, uuid) owner to ledger_owner;
revoke all on function public.check_balance_payment(uuid, numeric, date, text, uuid) from public, anon, authenticated, service_role;

create function public.collect_customer_balance(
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
  v_name        text;
  v_receivables uuid;
  v_money       uuid;
  v_open        numeric;
  v_amount      text;
begin
  perform public.check_balance_payment(p_company_id, p_amount, p_paid_on, p_method, p_request_id);
  if p_partner_id is not null then
    select p.name into v_name from public.partners p where p.id = p_partner_id and p.company_id = p_company_id;
    if v_name is null then
      raise exception 'KX006';
    end if;
  end if;
  select p.account_id into v_receivables from public.posting_accounts p
  where p.company_id = p_company_id and p.purpose = 'receivables';
  select p.account_id into v_money from public.posting_accounts p
  where p.company_id = p_company_id and p.purpose = p_method;
  if v_receivables is null or v_money is null then
    raise exception 'KX003';
  end if;

  -- Two collections from one customer take turns, so together they can't collect more than is owed.
  perform pg_advisory_xact_lock(hashtextextended(p_company_id::text || '/collect/' || coalesce(p_partner_id::text, '-'), 0));
  select b.balance - b.invoiced into v_open from public.open_partner_balances(p_company_id) b
  where b.account_id = v_receivables and b.partner_id is not distinct from p_partner_id;
  if p_amount > coalesce(v_open, 0) then
    raise exception 'KX007';
  end if;

  v_amount := round(p_amount, 2)::text;
  return public.ledger_post_entry(
    p_company_id, p_paid_on,
    case when p_partner_id is null then 'Arkëtim pa klient' else 'Arkëtim i borxhit · ' || v_name end,
    jsonb_build_array(
      jsonb_build_object('account_id', v_money, 'partner_id', p_partner_id, 'debit', v_amount),
      jsonb_build_object('account_id', v_receivables, 'partner_id', p_partner_id, 'credit', v_amount)),
    'payment', p_request_id, null, null);
end;
$$;

alter function public.collect_customer_balance(uuid, uuid, numeric, date, text, uuid) owner to ledger_owner;
revoke all on function public.collect_customer_balance(uuid, uuid, numeric, date, text, uuid) from public, anon, service_role;
grant execute on function public.collect_customer_balance(uuid, uuid, numeric, date, text, uuid) to authenticated;

create function public.pay_payroll_balance(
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
  if p_kind is null or p_kind not in ('wages', 'wage_tax', 'pension') then
    raise exception 'KX007';
  end if;
  -- The accounts post_payroll credits.
  select a.id into v_account from public.accounts a
  where a.company_id = p_company_id
    and a.code = case p_kind when 'wages' then '4110' when 'wage_tax' then '4210' else '4310' end;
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
                else 'Pagesë e kontributeve pensionale' end,
    jsonb_build_array(
      jsonb_build_object('account_id', v_account, 'debit', v_amount),
      jsonb_build_object('account_id', v_money, 'credit', v_amount)),
    'payment', p_request_id, null, null);
end;
$$;

alter function public.pay_payroll_balance(uuid, text, numeric, date, text, uuid) owner to ledger_owner;
revoke all on function public.pay_payroll_balance(uuid, text, numeric, date, text, uuid) from public, anon, service_role;
grant execute on function public.pay_payroll_balance(uuid, text, numeric, date, text, uuid) to authenticated;
