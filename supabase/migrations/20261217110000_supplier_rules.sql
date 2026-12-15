-- Kontix #356: what a person confirmed for a supplier (the account, the category and the VAT code), so the
-- supplier's next document starts from it. One row per company and supplier. It only makes a better
-- proposal: the "never safe" triggers of 20261118100100_drafts_decisions.sql don't read it.
--
-- The rule is saved by a trigger when a draft becomes posted, in the transaction of post_draft (which
-- stays as it is). It is read from the lines that were posted, so a draft changed with "Ndrysho" saves the
-- corrected values, and each new approval replaces the supplier's row. Which values:
--   the supplier: the partner on a line, else the draft's partner (the order draft_check uses). post_draft
--     has already put the supplier of an AI document on the draft, a new one too.
--   the account: the cost lines are the debits on an expense account, or on one a purchase category uses
--     (goods, equipment), without the VAT lines. With several accounts, the one with the largest sum is
--     remembered: one rule can't say how a bill is split.
--   the VAT code: that account's largest line. Null when it has none (a company that isn't VAT-registered).
--   the category: the draft's own, only when it still belongs to that account ("Ndrysho" may change the
--     account and leave the category).
-- Nothing is saved, and an older rule stays, for a draft with no partner, a partner that is only a customer,
-- no cost line (a sale, a payment, an advance, a credit note), or a source other than 'ai' and 'manual' (opening
-- balances and imports aren't a purchase someone approved). A rejected draft never gets here.

create table public.supplier_rules (
  company_id   uuid not null references public.companies (id),
  partner_id   uuid not null,
  account_id   uuid not null,
  category_id  uuid,
  vat_code_id  uuid references public.vat_codes (id),
  confirmed_by uuid not null references auth.users (id),
  confirmed_at timestamptz not null,
  primary key (company_id, partner_id),
  foreign key (partner_id, company_id) references public.partners (id, company_id),
  foreign key (account_id, company_id) references public.accounts (id, company_id),
  foreign key (category_id, company_id) references public.categories (id, company_id)
);

create function public.remember_supplier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_partner uuid;
  v_account uuid;
  v_vat     uuid;
begin
  v_partner := coalesce((select l.partner_id from public.entry_draft_lines l
                         where l.draft_id = new.id and l.partner_id is not null order by l.line_no limit 1),
                        new.partner_id);
  if not exists (select 1 from public.partners p
                 where p.id = v_partner and p.company_id = new.company_id and p.kind in ('supplier', 'both')) then
    return null;
  end if;

  select l.account_id, (array_agg(l.vat_code_id order by l.debit desc, l.line_no))[1] into v_account, v_vat
  from public.entry_draft_lines l
  join public.accounts a on a.id = l.account_id
  where l.draft_id = new.id and l.debit > 0 and l.vat_role is distinct from 'tax'
    and (a.type = 'expense' or exists (select 1 from public.categories c
                                       where c.account_id = l.account_id and c.direction = 'in'))
  group by l.account_id
  order by sum(l.debit) desc, min(l.line_no)
  limit 1;
  if v_account is null then
    return null;
  end if;

  insert into public.supplier_rules (company_id, partner_id, account_id, category_id, vat_code_id, confirmed_by, confirmed_at)
  values (new.company_id, v_partner, v_account,
          (select c.id from public.categories c where c.id = new.category_id and c.account_id = v_account),
          v_vat, new.posted_by, new.posted_at)
  on conflict (company_id, partner_id) do update
  set account_id = excluded.account_id, category_id = excluded.category_id, vat_code_id = excluded.vat_code_id,
      confirmed_by = excluded.confirmed_by, confirmed_at = excluded.confirmed_at;
  return null;
end;
$$;
revoke all on function public.remember_supplier() from public, anon, authenticated, service_role;

create trigger entry_drafts_remember_supplier
  after update of status on public.entry_drafts
  for each row
  when (new.status = 'posted' and old.status = 'draft' and new.source in ('ai', 'manual'))
  execute function public.remember_supplier();

-- Members and the worker read. Nobody has a write right: only the trigger writes, as the table's owner.
alter table public.supplier_rules enable row level security;
revoke all on public.supplier_rules from anon, authenticated, service_role, kontix_worker, ledger_owner;
grant select on public.supplier_rules to authenticated, kontix_worker;
create policy "read own companies" on public.supplier_rules
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "worker reads supplier rules" on public.supplier_rules
  for select to kontix_worker using (true);
