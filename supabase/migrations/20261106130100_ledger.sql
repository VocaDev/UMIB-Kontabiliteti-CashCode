-- Kontix #52, migration 2: chart of accounts, periods, the journal with its hash chain, and balances.
-- Only the ledger functions (owned by ledger_owner, next issue) write the journal tables.
-- Posting rules: notes/architecture.md, sections 6 to 8.

-- ---------------------------------------------------------------------------
-- accounts: the chart of accounts, one per company
-- ---------------------------------------------------------------------------
create table public.accounts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  code        text not null check (btrim(code) <> ''),
  name_sq     text not null check (btrim(name_sq) <> ''),
  name_en     text,
  type        text not null check (type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  parent_id   uuid,
  is_postable boolean not null default true,  -- false for group accounts
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (company_id, code),
  unique (id, company_id),
  foreign key (parent_id, company_id) references public.accounts (id, company_id)
);

-- ---------------------------------------------------------------------------
-- periods: months, open or sealed
-- ---------------------------------------------------------------------------
create table public.periods (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id),
  year            int not null check (year between 2000 and 2100),
  month           int not null check (month between 1 and 12),
  status          text not null default 'open' check (status in ('open', 'sealed')),
  sealed_by       uuid references auth.users (id),
  sealed_at       timestamptz,
  seal_reason     text,
  checkpoint_hash text check (checkpoint_hash ~ '^[0-9a-f]{64}$'),
  unique (company_id, year, month),
  unique (id, company_id),
  check (status = 'open' or (sealed_at is not null and btrim(coalesce(seal_reason, '')) <> ''))
);

-- ---------------------------------------------------------------------------
-- chain_heads: the end of each company's hash chain. post_entry locks this row,
-- so postings inside one company take turns and get numbers without gaps.
-- ---------------------------------------------------------------------------
create table public.chain_heads (
  company_id uuid primary key references public.companies (id),
  last_seq   bigint not null default 0 check (last_seq >= 0),
  last_hash  text not null default repeat('0', 64) check (last_hash ~ '^[0-9a-f]{64}$')
);

-- ---------------------------------------------------------------------------
-- journal_entries and journal_lines: posted entries only. Drafts live elsewhere.
-- ---------------------------------------------------------------------------
create table public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  period_id   uuid not null,
  seq         bigint not null check (seq > 0),          -- per company, no gaps
  entry_no    text not null check (btrim(entry_no) <> ''),  -- RK-2026-0182
  entry_date  date not null,
  description text not null check (btrim(description) <> ''),
  source      text not null
              check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening')),
  source_id   uuid,
  reversal_of uuid,
  document_id uuid,  -- the foreign key comes with the documents table (next issue)
  prev_hash   text not null check (prev_hash ~ '^[0-9a-f]{64}$'),
  hash        text not null check (hash ~ '^[0-9a-f]{64}$'),
  posted_by   uuid references auth.users (id),  -- the person who approved
  posted_at   timestamptz not null default now(),
  unique (company_id, seq),
  unique (company_id, entry_no),
  unique (id, company_id),
  foreign key (period_id, company_id) references public.periods (id, company_id),
  foreign key (reversal_of, company_id) references public.journal_entries (id, company_id),
  check ((reversal_of is null) = (source <> 'reversal'))
);

-- An entry is reversed at most once.
create unique index journal_entries_reversal_of_key
  on public.journal_entries (reversal_of) where reversal_of is not null;
create index journal_entries_company_date_idx on public.journal_entries (company_id, entry_date);

create table public.journal_lines (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null,
  company_id  uuid not null,
  line_no     int not null check (line_no > 0),
  account_id  uuid not null,
  partner_id  uuid,  -- the foreign key comes with the partners table, in migration 3
  debit       numeric(18,2) not null default 0 check (debit >= 0),
  credit      numeric(18,2) not null default 0 check (credit >= 0),
  description text,
  unique (entry_id, line_no),
  -- The line, its entry and its account belong to the same company.
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (account_id, company_id) references public.accounts (id, company_id),
  -- Exactly one side above zero: never both, never neither.
  check ((debit > 0) <> (credit > 0))
);

create index journal_lines_company_account_idx on public.journal_lines (company_id, account_id);

-- ---------------------------------------------------------------------------
-- account_balances: debit and credit per account per month, updated by post_entry.
-- Reports read these, never the sum of all lines.
-- ---------------------------------------------------------------------------
create table public.account_balances (
  company_id uuid not null,
  account_id uuid not null,
  period_id  uuid not null,
  debit      numeric(18,2) not null default 0 check (debit >= 0),
  credit     numeric(18,2) not null default 0 check (credit >= 0),
  primary key (company_id, account_id, period_id),
  foreign key (account_id, company_id) references public.accounts (id, company_id),
  foreign key (period_id, company_id) references public.periods (id, company_id)
);

create index account_balances_company_period_idx on public.account_balances (company_id, period_id);

-- ---------------------------------------------------------------------------
-- Posted entries never change. This trigger rejects UPDATE, DELETE and TRUNCATE
-- for every role, including the ledger functions and the service role.
-- A mistake is corrected with a reversing entry (reverse_entry, next issue).
-- ---------------------------------------------------------------------------
create function public.reject_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'KX011'
    using detail = format('%s is append-only: rows are never updated or deleted.', tg_table_name),
          hint = 'Correct a posted entry with a reversing entry.';
end;
$$;

create trigger journal_entries_append_only
  before update or delete on public.journal_entries
  for each row execute function public.reject_change();
create trigger journal_entries_no_truncate
  before truncate on public.journal_entries
  for each statement execute function public.reject_change();

create trigger journal_lines_append_only
  before update or delete on public.journal_lines
  for each row execute function public.reject_change();
create trigger journal_lines_no_truncate
  before truncate on public.journal_lines
  for each statement execute function public.reject_change();

-- The account code is part of every entry's hash, so it can't change once the account has posted lines.
create function public.guard_account_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.code is distinct from old.code
     and exists (select 1 from public.journal_lines l where l.account_id = old.id) then
    raise exception 'KX012'
      using detail = 'The account code is part of the hash chain and can''t change after posting.';
  end if;
  return new;
end;
$$;

create trigger accounts_code_frozen_after_posting
  before update of code on public.accounts
  for each row execute function public.guard_account_code();

-- ---------------------------------------------------------------------------
-- Rights and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.accounts enable row level security;
alter table public.periods enable row level security;
alter table public.chain_heads enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.account_balances enable row level security;

revoke all on public.accounts, public.periods, public.chain_heads,
  public.journal_entries, public.journal_lines, public.account_balances
  from anon, authenticated;

-- Signed-in users read the books of their own companies. The journal is read-only for them.
grant select on public.accounts, public.periods, public.journal_entries,
  public.journal_lines, public.account_balances to authenticated;

create policy "read own companies" on public.accounts
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.periods
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.journal_entries
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.journal_lines
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.account_balances
  for select to authenticated using (public.company_role(company_id) is not null);

-- The chart of accounts is edited by the admin and the accountant. Unused accounts are
-- deactivated, not deleted, so there is no delete right.
grant insert (company_id, code, name_sq, name_en, type, parent_id, is_postable, is_active),
  update (code, name_sq, name_en, type, parent_id, is_postable, is_active)
  on public.accounts to authenticated;

create policy "add accounts as accountant" on public.accounts
  for insert to authenticated
  with check (public.company_role(company_id) in ('admin', 'accountant'));
create policy "edit accounts as accountant" on public.accounts
  for update to authenticated
  using (public.company_role(company_id) in ('admin', 'accountant'))
  with check (public.company_role(company_id) in ('admin', 'accountant'));

-- ledger_owner: the role of post_entry, seal_period and the other ledger functions.
-- They check the caller's role themselves, so their policies don't filter by company.
grant select on public.accounts to ledger_owner;
grant select, update on public.periods to ledger_owner;
grant select, insert, update on public.chain_heads, public.account_balances to ledger_owner;
grant select, insert on public.journal_entries, public.journal_lines to ledger_owner;

create policy "ledger functions" on public.accounts
  for select to ledger_owner using (true);
create policy "ledger functions" on public.periods
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.chain_heads
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.journal_entries
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.journal_lines
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.account_balances
  for all to ledger_owner using (true) with check (true);

-- kontix_worker (the AI) reads the chart of accounts to propose drafts. Nothing else in the ledger.
grant select on public.accounts to kontix_worker;
create policy "worker reads accounts" on public.accounts
  for select to kontix_worker using (true);
