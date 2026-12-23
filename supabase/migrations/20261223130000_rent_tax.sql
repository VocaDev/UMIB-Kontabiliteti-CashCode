-- Kontix #392: the 9% tax held back from rent (ATK form WR).
--
-- Whoever pays rent holds back 9% of the gross rent when it is paid or credited, unless the landlord's income is
-- exempt, and pays it to ATK by the 15th of the next month: Law 06/L-105, article 31.3 (companies) and
-- Law 05/L-028, article 39.4 (individual businesses). The rent is the amount without VAT.
--
-- Rent is any posted entry that debits 6020. Its tax can be in the entry itself (a credit on 4220, as the expense
-- form writes it), or in an entry of its own, which post_rent_tax makes:
--   the rent is still owed    debit the supplier, credit 4220: the landlord is owed the rest
--   the rent was paid whole   debit 6020, credit 4220: what the landlord got is the rent after tax, so the gross
--                             rent is that amount / (100% - 9%), and the company bears the tax
-- 'exempt' records that this landlord's income is exempt, so nobody is asked again; it can still be withheld later.
--
-- Errors: KX006 not the company's admin or accountant, or an unknown entry; KX007 not a rent entry, or a bad answer;
-- KX010 already withheld; KX003 a missing account; KX004 / KX005 the month, from ledger_post_entry;
-- KX033 (new) a Storno of a rent whose tax is in an entry of its own: reverse the tax first.

-- ---------------------------------------------------------------------------
-- Rates are configuration (AGENTS.md rule 6), with the date they are valid from, like vat_rates.
-- ---------------------------------------------------------------------------
create table public.tax_rates (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('rent_withheld')),
  valid_from date not null,
  valid_to   date,
  rate       numeric(6,3) not null check (rate > 0 and rate < 100),  -- percent
  check (valid_to is null or valid_to >= valid_from),
  unique (kind, valid_from)
);
insert into public.tax_rates (kind, valid_from, rate) values ('rent_withheld', '2015-09-01', 9);
alter table public.tax_rates enable row level security;
revoke all on public.tax_rates from anon, authenticated, service_role;
grant select on public.tax_rates to authenticated, ledger_owner;
create policy "read rates" on public.tax_rates for select to authenticated, ledger_owner using (true);

-- The liability, in new companies from the template and in the ones that exist from here. A company that already
-- uses the code 4220 keeps its own account, as with 1291 (20261218130000).
insert into public.account_templates (code, name_sq, name_en, type) values
  ('4220', 'Tatimi i mbajtur në burim nga qiraja', 'Tax withheld from rent', 'liability');
insert into public.accounts (company_id, code, name_sq, name_en, type)
select a.company_id, t.code, t.name_sq, t.name_en, t.type
from public.accounts a cross join public.account_templates t
where a.code = '4210' and t.code = '4220'
on conflict (company_id, code) do nothing;

-- ---------------------------------------------------------------------------
-- rent_tax_decisions: one row per answer, append-only like the journal. The last one counts, and a withheld one
-- only while its entry isn't reversed.
-- ---------------------------------------------------------------------------
create table public.rent_tax_decisions (
  id           uuid primary key,
  company_id   uuid not null references public.companies (id),
  entry_id     uuid not null,
  decision     text not null check (decision in ('withheld', 'exempt')),
  base         numeric(18,2) not null check (base > 0),  -- the gross rent
  tax          numeric(18,2) not null check (tax >= 0),
  tax_entry_id uuid,
  decided_by   uuid,  -- no foreign key, like audit_log
  created_at   timestamptz not null default clock_timestamp(),
  check (case decision when 'withheld' then tax > 0 and tax_entry_id is not null else tax = 0 and tax_entry_id is null end),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (tax_entry_id, company_id) references public.journal_entries (id, company_id)
);
create index rent_tax_decisions_entry_idx on public.rent_tax_decisions (entry_id);
create index rent_tax_decisions_tax_entry_idx on public.rent_tax_decisions (tax_entry_id);
create index rent_tax_decisions_company_idx on public.rent_tax_decisions (company_id);
create trigger rent_tax_decisions_append_only before update or delete on public.rent_tax_decisions
  for each row execute function public.reject_change();
create trigger rent_tax_decisions_no_truncate before truncate on public.rent_tax_decisions
  for each statement execute function public.reject_change();
alter table public.rent_tax_decisions enable row level security;
revoke all on public.rent_tax_decisions from anon, authenticated, service_role;
grant select on public.rent_tax_decisions to authenticated;
create policy "read own companies" on public.rent_tax_decisions
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.rent_tax_decisions to ledger_owner;
create policy "ledger functions" on public.rent_tax_decisions for all to ledger_owner using (true) with check (true);

-- What is withheld from a bill lowers what is open on it, like a payment.
alter table public.invoice_payments drop constraint invoice_payments_method_check;
alter table public.invoice_payments add constraint invoice_payments_method_check
  check (method in ('bank', 'cash', 'rent_tax'));

-- ---------------------------------------------------------------------------
-- rent_tax_rows: the rent of some days and its tax. Invoker rights, so a reader sees only his companies.
--   state  withheld | exempt | open (nobody answered yet)
--   base   the gross rent; tax: what is withheld, or what would be when the state is not 'withheld'
--   mode   how an open one would be posted: 'owed' from what the landlord is still owed, 'paid' on top
-- ---------------------------------------------------------------------------
create function public.rent_tax_rows(p_company_id uuid, p_from date, p_to date)
returns table (entry_id uuid, period_id uuid, entry_no text, entry_date date, description text,
               partner_id uuid, partner_name text, state text, base numeric, tax numeric, mode text)
language sql
stable
security invoker
set search_path = ''
as $$
  with acc as (
    select max(a.id::text) filter (where a.code = '6020')::uuid as rent,
           max(a.id::text) filter (where a.code = '4220')::uuid as tax,
           (select p.account_id from public.posting_accounts p
            where p.company_id = p_company_id and p.purpose = 'payables') as payable
    from public.accounts a where a.company_id = p_company_id and a.code in ('6020', '4220')
  ), rents as (
    select e.id, e.period_id, e.entry_no, e.entry_date, e.description, e.source, s.*,
           (select r.rate from public.tax_rates r
            where r.kind = 'rent_withheld' and r.valid_from <= e.entry_date and (r.valid_to is null or r.valid_to >= e.entry_date)
            order by r.valid_from desc limit 1) as rate
    from acc
    cross join public.journal_entries e
    cross join lateral (
      select coalesce(sum(l.debit - l.credit) filter (where l.account_id = acc.rent), 0) as net,
             coalesce(sum(l.credit - l.debit) filter (where l.account_id = acc.tax), 0) as inside,
             coalesce(sum(l.credit - l.debit) filter (where l.account_id = acc.payable), 0) as credited,
             max(l.partner_id::text)::uuid as partner
      from public.journal_lines l where l.entry_id = e.id) s
    where e.company_id = p_company_id and e.entry_date between p_from and p_to
      and e.source not in ('opening', 'closing', 'reversal')
      and exists (select 1 from public.journal_lines l where l.entry_id = e.id and l.account_id = acc.rent)
      and s.net > 0
      and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      -- The entry that only adds the tax to a rent paid whole is not a rent
      and not exists (select 1 from public.rent_tax_decisions d where d.tax_entry_id = e.id)
  ), answered as (
    select r.*, w.base as withheld_base, w.tax as withheld_tax,
           (select x.decision = 'exempt' from public.rent_tax_decisions x where x.entry_id = r.id
            order by x.created_at desc, x.id limit 1) as is_exempt,
           round(r.net * r.rate / 100, 2) as owed_tax
    from rents r
    left join lateral (
      select d.base, d.tax from public.rent_tax_decisions d
      where d.entry_id = r.id and d.decision = 'withheld'
        and not exists (select 1 from public.journal_entries x where x.reversal_of = d.tax_entry_id)
      order by d.created_at desc limit 1) w on true
  ), moded as (
    select a.*, case
        when a.credited < a.owed_tax then 'paid'
        when coalesce(case when a.source = 'invoice'
          then (select o.amount_open from public.invoices i join public.invoice_open_amounts o on o.invoice_id = i.id
                where i.entry_id = a.id)
          else (select b.balance - b.invoiced from public.open_partner_balances(p_company_id) b, acc
                where b.account_id = acc.payable and b.partner_id is not distinct from a.partner) end, 0) >= a.owed_tax then 'owed'
        else 'paid' end as how
    from answered a
  )
  select m.id, m.period_id, m.entry_no, m.entry_date, m.description, m.partner, p.name,
         case when m.withheld_tax is not null or m.inside > 0 then 'withheld' when m.is_exempt then 'exempt' else 'open' end,
         (case when m.withheld_tax is not null then m.withheld_base when m.inside > 0 or m.how = 'owed' then m.net
               else m.net + round(m.net * m.rate / (100 - m.rate), 2) end)::numeric(18,2),
         (case when m.withheld_tax is not null then m.withheld_tax when m.inside > 0 then m.inside when m.how = 'owed' then m.owed_tax
               else round(m.net * m.rate / (100 - m.rate), 2) end)::numeric(18,2),
         m.how
  from moded m left join public.partners p on p.id = m.partner
  order by m.entry_date, m.entry_no;
$$;
revoke all on function public.rent_tax_rows(uuid, date, date) from public, anon, service_role;
grant execute on function public.rent_tax_rows(uuid, date, date) to authenticated, ledger_owner;

-- ---------------------------------------------------------------------------
-- post_rent_tax
-- ---------------------------------------------------------------------------
create function public.post_rent_tax(p_entry_id uuid, p_decision text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry   record;
  v_row     record;
  v_tax     uuid;
  v_other   uuid;
  v_id      uuid := gen_random_uuid();
  v_posted  uuid;
  v_invoice uuid;
begin
  select e.company_id, e.entry_date, e.source into v_entry from public.journal_entries e where e.id = p_entry_id;
  if v_entry.company_id is null
     or coalesce(public.company_role(v_entry.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_decision is null or p_decision not in ('withheld', 'exempt') then
    raise exception 'KX007';
  end if;
  -- Two answers to the same rent take turns, and so do this and a payment of the same bill
  perform pg_advisory_xact_lock(hashtextextended(p_entry_id::text || '/rent-tax', 0));
  if v_entry.source = 'invoice' then
    select i.id into v_invoice from public.invoices i where i.entry_id = p_entry_id for update;
  end if;

  select r.* into v_row from public.rent_tax_rows(v_entry.company_id, v_entry.entry_date, v_entry.entry_date) r
  where r.entry_id = p_entry_id;
  if v_row.entry_id is null then
    raise exception 'KX007';
  end if;
  if v_row.state = 'withheld' or v_row.state = p_decision then
    raise exception 'KX010';
  end if;

  -- What a landlord without an invoice is owed can be paid at the same moment: the lock of pay_supplier_balance, then
  -- the row is read again
  if v_row.mode = 'owed' and v_invoice is null then
    perform pg_advisory_xact_lock(hashtextextended(v_entry.company_id::text || '/' || coalesce(v_row.partner_id::text, '-'), 0));
    select r.* into v_row from public.rent_tax_rows(v_entry.company_id, v_entry.entry_date, v_entry.entry_date) r
    where r.entry_id = p_entry_id;
  end if;

  if p_decision = 'withheld' then
    if v_row.tax is null or v_row.tax <= 0 then
      raise exception 'KX007';
    end if;
    select a.id into v_tax from public.accounts a where a.company_id = v_entry.company_id and a.code = '4220';
    if v_row.mode = 'owed' then
      select p.account_id into v_other from public.posting_accounts p
      where p.company_id = v_entry.company_id and p.purpose = 'payables';
    else
      select a.id into v_other from public.accounts a where a.company_id = v_entry.company_id and a.code = '6020';
    end if;
    if v_tax is null or v_other is null then
      raise exception 'KX003';
    end if;
    v_posted := public.ledger_post_entry(v_entry.company_id, v_entry.entry_date,
      'Tatimi në qira · ' || v_row.entry_no || coalesce(' · ' || v_row.partner_name, ''),
      jsonb_build_array(
        jsonb_build_object('account_id', v_other, 'partner_id', v_row.partner_id, 'debit', v_row.tax::text),
        jsonb_build_object('account_id', v_tax, 'partner_id', v_row.partner_id, 'credit', v_row.tax::text)),
      'payment', v_id, null, null);
    if v_row.mode = 'owed' and v_invoice is not null then
      insert into public.invoice_payments (company_id, invoice_id, entry_id, amount, paid_on, method, request_id, created_by)
      values (v_entry.company_id, v_invoice, v_posted, v_row.tax, v_entry.entry_date, 'rent_tax', v_id, public.current_user_id());
    end if;
  end if;

  insert into public.rent_tax_decisions (id, company_id, entry_id, decision, base, tax, tax_entry_id, decided_by)
  values (v_id, v_entry.company_id, p_entry_id, p_decision, v_row.base, case when p_decision = 'withheld' then v_row.tax else 0 end,
          v_posted, public.current_user_id());
  return v_id;
end;
$$;
alter function public.post_rent_tax(uuid, text) owner to ledger_owner;
revoke all on function public.post_rent_tax(uuid, text) from public, anon, service_role;
grant execute on function public.post_rent_tax(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A rent whose tax stands in its own entry can't be reversed alone: the tax would stay owed to ATK for a rent that
-- isn't in the books. A trigger, so it holds for every function that reverses.
-- ---------------------------------------------------------------------------
create function public.reject_rent_storno()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.rent_tax_decisions d
             where d.entry_id = new.reversal_of and d.decision = 'withheld'
               and not exists (select 1 from public.journal_entries r where r.reversal_of = d.tax_entry_id)) then
    raise exception 'KX033';
  end if;
  return new;
end;
$$;
alter function public.reject_rent_storno() owner to ledger_owner;
revoke all on function public.reject_rent_storno() from public, anon, authenticated, service_role;
create trigger journal_entries_rent_storno before insert on public.journal_entries
  for each row when (new.reversal_of is not null) execute function public.reject_rent_storno();

-- ---------------------------------------------------------------------------
-- pay_payroll_balance, from 20261221140000_open_balances.sql, also pays the tax held back from rent (4220).
-- create or replace keeps its owner and its rights.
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
  if p_kind is null or p_kind not in ('wages', 'wage_tax', 'pension', 'rent_tax') then
    raise exception 'KX007';
  end if;
  -- The accounts post_payroll and post_rent_tax credit.
  select a.id into v_account from public.accounts a
  where a.company_id = p_company_id
    and a.code = case p_kind when 'wages' then '4110' when 'wage_tax' then '4210'
                             when 'rent_tax' then '4220' else '4310' end;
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
                else 'Pagesë e kontributeve pensionale' end,
    jsonb_build_array(
      jsonb_build_object('account_id', v_account, 'debit', v_amount),
      jsonb_build_object('account_id', v_money, 'credit', v_amount)),
    'payment', p_request_id, null, null);
end;
$$;
