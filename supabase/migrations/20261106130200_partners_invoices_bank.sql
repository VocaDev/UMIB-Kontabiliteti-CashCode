-- Kontix #52, migration 3: VAT rates, partners, invoices and bank lines.
-- VAT rates are data, not constants. Amounts are numeric(18,2).

-- ---------------------------------------------------------------------------
-- vat_rates: reference data shared by all companies, so no company_id.
-- A rate change is a new row with its own valid_from, never an edit of the old one.
-- ---------------------------------------------------------------------------
create table public.vat_rates (
  id         uuid primary key default gen_random_uuid(),
  code       text not null check (code in ('standard', 'reduced', 'zero', 'exempt')),
  rate       numeric(5,2) not null check (rate >= 0 and rate < 100),
  label_sq   text not null,
  label_en   text not null,
  valid_from date not null,
  valid_to   date,
  unique (code, valid_from),
  check (valid_to is null or valid_to >= valid_from),
  check (code not in ('zero', 'exempt') or rate = 0)
);

-- Kosovo VAT law 05/L-037, in force since 1 September 2015.
insert into public.vat_rates (code, rate, label_sq, label_en, valid_from) values
  ('standard', 18.00, 'Norma standarde 18%', 'Standard rate 18%', '2015-09-01'),
  ('reduced',   8.00, 'Norma e reduktuar 8%', 'Reduced rate 8%', '2015-09-01'),
  ('zero',      0.00, 'Norma zero, me të drejtë kreditimi', 'Zero rate, with input VAT credit', '2015-09-01'),
  ('exempt',    0.00, 'E liruar, pa të drejtë kreditimi', 'Exempt, no input VAT credit', '2015-09-01');

-- ---------------------------------------------------------------------------
-- partners: customers and suppliers, with NUI
-- ---------------------------------------------------------------------------
create table public.partners (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  name       text not null check (btrim(name) <> ''),
  nui        text,
  vat_number text,
  kind       text not null default 'both' check (kind in ('customer', 'supplier', 'both')),
  address    text,
  email      text,
  created_at timestamptz not null default now(),
  unique (id, company_id)
);

create unique index partners_company_nui_key on public.partners (company_id, nui) where nui is not null;
create index partners_company_id_idx on public.partners (company_id);

-- Journal lines may name a partner of the same company.
alter table public.journal_lines
  add foreign key (partner_id, company_id) references public.partners (id, company_id);

-- ---------------------------------------------------------------------------
-- invoices and invoice_lines. A posted invoice never changes: it has its journal entry.
-- ---------------------------------------------------------------------------
create table public.invoices (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id),
  kind                text not null check (kind in ('sales', 'purchase')),
  partner_id          uuid not null,
  number              text not null check (btrim(number) <> ''),
  issue_date          date not null,
  due_date            date,
  status              text not null default 'draft' check (status in ('draft', 'posted')),
  net_total           numeric(18,2) not null default 0,
  vat_total           numeric(18,2) not null default 0,
  gross_total         numeric(18,2) not null default 0,
  entry_id            uuid,  -- set by post_invoice
  document_id         uuid,  -- the foreign key comes with the documents table (next issue)
  corrects_invoice_id uuid,  -- credit notes: open question in the spec
  created_by          uuid references auth.users (id) default auth.uid(),
  created_at          timestamptz not null default now(),
  unique (id, company_id),
  foreign key (partner_id, company_id) references public.partners (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (corrects_invoice_id, company_id) references public.invoices (id, company_id),
  check (gross_total = net_total + vat_total),
  check (due_date is null or due_date >= issue_date),
  check ((status = 'posted') = (entry_id is not null))
);

-- Our own sales numbers are unique; a supplier's number is unique per supplier.
create unique index invoices_sales_number_key
  on public.invoices (company_id, number) where kind = 'sales';
create unique index invoices_purchase_number_key
  on public.invoices (company_id, partner_id, number) where kind = 'purchase';
create index invoices_company_status_idx on public.invoices (company_id, status);

create table public.invoice_lines (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null,
  company_id  uuid not null,
  line_no     int not null check (line_no > 0),
  description text not null check (btrim(description) <> ''),
  quantity    numeric(18,3) not null default 1 check (quantity <> 0),
  unit_price  numeric(18,4) not null,  -- a price, not an amount: fuel costs 1,389 €/l
  vat_rate_id uuid references public.vat_rates (id),  -- null if the company isn't VAT-registered
  account_id  uuid,  -- revenue or expense
  net         numeric(18,2) not null,
  vat         numeric(18,2) not null default 0,
  unique (invoice_id, line_no),
  foreign key (invoice_id, company_id) references public.invoices (id, company_id) on delete cascade,
  foreign key (account_id, company_id) references public.accounts (id, company_id)
);

-- A posted invoice and its lines can't be edited or deleted (KX010: already posted).
create function public.reject_posted_invoice_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_table_name = 'invoices' then
    v_status := old.status;
  else
    -- A line can't leave a posted invoice, and can't be added to or moved onto one.
    if tg_op in ('UPDATE', 'DELETE') then
      select i.status into v_status from public.invoices i where i.id = old.invoice_id;
    end if;
    if tg_op in ('INSERT', 'UPDATE') and v_status is distinct from 'posted' then
      select i.status into v_status from public.invoices i where i.id = new.invoice_id;
    end if;
  end if;

  if v_status = 'posted' then
    raise exception 'KX010' using detail = 'A posted invoice never changes. Correct it with a credit note.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger invoices_frozen_after_posting
  before update or delete on public.invoices
  for each row execute function public.reject_posted_invoice_change();
create trigger invoice_lines_frozen_after_posting
  before insert or update or delete on public.invoice_lines
  for each row execute function public.reject_posted_invoice_change();

-- ---------------------------------------------------------------------------
-- bank_accounts and bank_lines. A bank line reaches the books only through reconciliation.
-- ---------------------------------------------------------------------------
create table public.bank_accounts (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  account_id uuid not null,  -- the ledger account, for example 2610 Banka, ProCredit
  bank_name  text not null check (btrim(bank_name) <> ''),
  iban       text,
  created_at timestamptz not null default now(),
  unique (id, company_id),
  unique (company_id, account_id),
  foreign key (account_id, company_id) references public.accounts (id, company_id)
);

create table public.bank_lines (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  bank_account_id uuid not null,
  job_id          uuid,  -- the import; the foreign key comes with the jobs table (next issue)
  booking_date    date not null,
  amount          numeric(18,2) not null check (amount <> 0),  -- plus in, minus out
  reference       text,
  counterparty    text,
  line_hash       text not null,  -- the same statement line imported twice is skipped
  status          text not null default 'imported'
                  check (status in ('imported', 'suggested', 'waiting_owner', 'reconciled')),
  created_at      timestamptz not null default now(),
  unique (bank_account_id, line_hash),
  foreign key (bank_account_id, company_id) references public.bank_accounts (id, company_id)
);

create index bank_lines_company_status_idx on public.bank_lines (company_id, status);

-- ---------------------------------------------------------------------------
-- Rights and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.vat_rates enable row level security;
alter table public.partners enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.bank_lines enable row level security;

revoke all on public.vat_rates, public.partners, public.invoices, public.invoice_lines,
  public.bank_accounts, public.bank_lines
  from anon, authenticated;

-- vat_rates: everyone signed in reads them, nobody changes them from the app.
grant select on public.vat_rates to authenticated, ledger_owner, kontix_worker;
create policy "everyone reads vat rates" on public.vat_rates
  for select to authenticated, ledger_owner, kontix_worker using (true);

-- partners, invoices, invoice lines, bank accounts: members read, admin and accountant edit.
grant select, insert, update, delete on public.partners,
  public.invoice_lines, public.bank_accounts to authenticated;

-- invoices: users type only these columns. status, entry_id and the three totals are set
-- only by the ledger functions, so an invoice can't be marked posted by hand, skipping post_invoice.
grant select, delete on public.invoices to authenticated;
grant insert (company_id, kind, partner_id, number, issue_date, due_date, document_id, corrects_invoice_id)
  on public.invoices to authenticated;
grant update (partner_id, number, issue_date, due_date, document_id, corrects_invoice_id)
  on public.invoices to authenticated;

create policy "read own companies" on public.partners
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "edit as accountant" on public.partners
  for all to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));

create policy "read own companies" on public.invoices
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "edit as accountant" on public.invoices
  for all to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));

create policy "read own companies" on public.invoice_lines
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "edit as accountant" on public.invoice_lines
  for all to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));

create policy "read own companies" on public.bank_accounts
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "edit as accountant" on public.bank_accounts
  for all to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));

-- bank_lines are facts from the bank statement: users only read them.
-- The import job (kontix_worker) adds them; reconcile_bank_line (ledger_owner) changes the status.
grant select on public.bank_lines to authenticated;
create policy "read own companies" on public.bank_lines
  for select to authenticated using (public.company_role(company_id) is not null);

-- ledger_owner: post_invoice and reconcile_bank_line.
grant select, update on public.invoices, public.bank_lines to ledger_owner;
grant select on public.invoice_lines, public.partners, public.bank_accounts to ledger_owner;
create policy "ledger functions" on public.invoices
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.invoice_lines
  for select to ledger_owner using (true);
create policy "ledger functions" on public.partners
  for select to ledger_owner using (true);
create policy "ledger functions" on public.bank_accounts
  for select to ledger_owner using (true);
create policy "ledger functions" on public.bank_lines
  for all to ledger_owner using (true) with check (true);

-- kontix_worker: reads partners to recognise suppliers, imports bank lines. No rights on invoices.
grant select on public.partners, public.bank_accounts to kontix_worker;
grant select, insert on public.bank_lines to kontix_worker;
create policy "worker reads partners" on public.partners
  for select to kontix_worker using (true);
create policy "worker reads bank accounts" on public.bank_accounts
  for select to kontix_worker using (true);
create policy "worker imports bank lines" on public.bank_lines
  for all to kontix_worker using (true) with check (status = 'imported');
