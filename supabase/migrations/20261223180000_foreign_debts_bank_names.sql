-- Kontix #330, found by the real user test:
--   1. An advert bought abroad is owed on 4020 (post_vat_case), and nothing on Shpenzimet could pay it. The same
--      function that pays the wages and the taxes now pays that account too, never more than it is owed.
--   2. A new company's bank accounts were called "Banka, ProCredit" and "Banka, TEB", also for a business with
--      another bank. New companies get plain names. Existing companies keep the names in their books.

-- ---------------------------------------------------------------------------
-- 1. pay_payroll_balance, from 20261223150000_small_business.sql, also pays foreign suppliers (4020).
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
  if p_kind is null or p_kind not in ('wages', 'wage_tax', 'pension', 'rent_tax', 'income_tax', 'foreign_suppliers') then
    raise exception 'KX007';
  end if;
  -- The accounts post_payroll, post_rent_tax, declare_quarter and post_vat_case credit.
  select a.id into v_account from public.accounts a
  where a.company_id = p_company_id
    and a.code = case p_kind when 'wages' then '4110' when 'wage_tax' then '4210'
                             when 'rent_tax' then '4220' when 'income_tax' then '4410'
                             when 'foreign_suppliers' then '4020' else '4310' end;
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
                when 'foreign_suppliers' then 'Pagesë te furnitorët e huaj'
                else 'Pagesë e kontributeve pensionale' end,
    jsonb_build_array(
      jsonb_build_object('account_id', v_account, 'debit', v_amount),
      jsonb_build_object('account_id', v_money, 'credit', v_amount)),
    'payment', p_request_id, null, null);
end;
$$;

-- create or replace keeps the owner and the grants; these repeat them so the rights are visible here.
alter function public.pay_payroll_balance(uuid, text, numeric, date, text, uuid) owner to ledger_owner;
revoke all on function public.pay_payroll_balance(uuid, text, numeric, date, text, uuid) from public, anon, service_role;
grant execute on function public.pay_payroll_balance(uuid, text, numeric, date, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The bank accounts of a new company
-- ---------------------------------------------------------------------------
update public.account_templates set name_sq = 'Banka', name_en = 'Bank' where code = '2610';
update public.account_templates set name_sq = 'Banka, llogaria e dytë', name_en = 'Bank, second account' where code = '2620';
