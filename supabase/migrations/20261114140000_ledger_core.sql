-- Kontix #80, part 2: the ledger core. VAT codes on journal lines, the posting function and the
-- functions built on it: reverse_entry, correct_entry ("Kam gabuar") and verify_chain.
-- The steps of post_entry and the hash format v2 are in notes/architecture.md, sections 6 and 7.
-- Every function here is owned by ledger_owner, the only role that writes the journal.

-- ---------------------------------------------------------------------------
-- vat_codes: reference data, like vat_rates. The ATK box is the column of the sales book (LSH)
-- or the purchase book (LB) from notes/kosovo-rules.md. To confirm with an accountant.
-- ---------------------------------------------------------------------------
create table public.vat_codes (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[a-z0-9_]+$'),
  kind          text not null
                check (kind in ('output', 'input', 'reverse_charge', 'import', 'exempt', 'out_of_scope')),
  vat_rate_code text check (vat_rate_code in ('standard', 'reduced', 'zero', 'exempt')),
  atk_box       text,
  label_sq      text not null,
  label_en      text not null
);

insert into public.vat_codes (code, kind, vat_rate_code, atk_box, label_sq, label_en) values
  ('out_18',             'output',         'standard', 'LSH 12',      'Shitje 18%',                                  'Sales at 18%'),
  ('out_8',              'output',         'reduced',  'LSH 14',      'Shitje 8%',                                   'Sales at 8%'),
  ('out_export',         'exempt',         'zero',     'LSH 11',      'Eksporte',                                    'Exports'),
  ('out_services_abroad','exempt',         'zero',     'LSH 10a',     'Shërbime jashtë Kosovës',                     'Services supplied abroad'),
  ('out_exempt_credit',  'exempt',         'zero',     'LSH 10c',     'Shitje të liruara me të drejtë kreditimi',    'Exempt sales with input VAT credit'),
  ('out_exempt',         'exempt',         'exempt',   'LSH 9',       'Shitje të liruara pa të drejtë kreditimi',    'Exempt sales without input VAT credit'),
  ('in_18',              'input',          'standard', 'LB 43',       'Blerje vendore 18%',                          'Domestic purchases at 18%'),
  ('in_8',               'input',          'reduced',  'LB 45',       'Blerje vendore 8%',                           'Domestic purchases at 8%'),
  ('in_invest_18',       'input',          'standard', 'LB 47',       'Blerje investive vendore 18%',                'Domestic investment purchases at 18%'),
  ('in_invest_8',        'input',          'reduced',  'LB 49',       'Blerje investive vendore 8%',                 'Domestic investment purchases at 8%'),
  ('in_import_18',       'import',         'standard', 'LB 35',       'Importe 18%',                                 'Imports at 18%'),
  ('in_import_8',        'import',         'reduced',  'LB 37',       'Importe 8%',                                  'Imports at 8%'),
  ('in_no_credit',       'input',          null,       'LB 33',       'Blerje me TVSH të pazbritshme',               'Purchases with non-deductible VAT'),
  ('in_vat_free',        'input',          'exempt',   'LB 31',       'Blerje pa TVSH',                              'Purchases without VAT'),
  ('rc_services_abroad', 'reverse_charge', 'standard', 'LSH 28, LB 65', 'Shërbime nga jashtë, ngarkesa e kundërt',  'Services bought abroad, reverse charge');

alter table public.vat_codes enable row level security;
revoke all on public.vat_codes from anon, authenticated;
grant select on public.vat_codes to authenticated, ledger_owner, kontix_worker;
create policy "everyone reads vat codes" on public.vat_codes
  for select to authenticated, ledger_owner, kontix_worker using (true);

-- ---------------------------------------------------------------------------
-- Journal lines get a VAT code and a role: base (the taxable amount) or tax (the VAT).
-- Both null on lines without VAT, or both set. No line was ever posted, so this changes nothing.
-- ---------------------------------------------------------------------------
alter table public.journal_lines
  add column vat_code_id uuid references public.vat_codes (id),
  add column vat_role    text check (vat_role in ('base', 'tax')),
  add constraint journal_lines_vat_both_or_neither check ((vat_code_id is null) = (vat_role is null));

-- New sources for the closing, depreciation and payroll entries (steps 9 and 10 of #73).
alter table public.journal_entries drop constraint journal_entries_source_check;
alter table public.journal_entries add constraint journal_entries_source_check
  check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening',
                    'closing', 'depreciation', 'payroll'));

-- A double click or a retry can't post the same thing twice (KX010).
create unique index journal_entries_source_key
  on public.journal_entries (company_id, source, source_id) where source_id is not null;

-- ---------------------------------------------------------------------------
-- Nothing writes the journal except the ledger functions, for any role. Supabase gives
-- service_role every right on new tables by default, so it loses them here, like anon and authenticated.
-- ---------------------------------------------------------------------------
revoke all on public.journal_entries, public.journal_lines, public.account_balances,
  public.chain_heads, public.audit_log from service_role;

-- The rule "EXECUTE revoked from public and anon" now covers the three trigger functions of #69 too.
-- A trigger fires without the EXECUTE right, so they keep working.
revoke all on function public.reject_change() from public, anon, authenticated;
revoke all on function public.guard_account_code() from public, anon, authenticated;
revoke all on function public.reject_posted_invoice_change() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- entry_counters: the entry number restarts each year, so RK-2027-0001 is the first entry of 2027.
-- seq keeps running for the hash chain; this counter is only for entry_no. post_entry moves it
-- under the chain-head lock, so the numbers of one year have no gaps. Only ledger_owner touches it.
-- ---------------------------------------------------------------------------
create table public.entry_counters (
  company_id uuid not null references public.companies (id),
  year       int not null check (year between 2000 and 2100),
  last_no    bigint not null check (last_no > 0),
  primary key (company_id, year)
);

alter table public.entry_counters enable row level security;
revoke all on public.entry_counters from anon, authenticated, service_role;
grant select, insert, update on public.entry_counters to ledger_owner;
create policy "ledger keeps the counters" on public.entry_counters
  for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Ownership: the ledger functions are owned by ledger_owner. To hand a function over, the migration's
-- role must be able to act as ledger_owner, and ledger_owner needs CREATE on the schema.
-- ---------------------------------------------------------------------------
grant ledger_owner to current_user with set true;
grant create on schema public to ledger_owner;

-- The signed-in user's id. ledger_owner has no rights in the auth schema, so it asks this function.
create function public.current_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid();
$$;
revoke all on function public.current_user_id() from public, anon, authenticated;
grant execute on function public.current_user_id() to ledger_owner;

-- ---------------------------------------------------------------------------
-- The canonical text of an entry, format v2 (architecture.md section 7). post_entry hashes it when it
-- posts, and verify_chain rebuilds it from the stored rows, so both use this one function.
-- p_lines: [{ line_no, account_code, debit, credit, partner_id, vat_code, vat_role }], amounts as
-- text with a dot and two decimals.
-- ---------------------------------------------------------------------------
create function public.ledger_escape(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(p_text, '\', '\\'), '|', '\|'), chr(10), '\n');
$$;

create function public.ledger_canonical_text(
  p_company_id uuid, p_seq bigint, p_entry_no text, p_entry_date date, p_description text,
  p_reversal_of uuid, p_prev_hash text, p_lines jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select concat_ws(chr(10),
    'v2|' || p_company_id::text || '|' || p_seq::text || '|' || public.ledger_escape(p_entry_no) || '|'
      || to_char(p_entry_date, 'YYYY-MM-DD') || '|' || public.ledger_escape(p_description) || '|'
      || coalesce(p_reversal_of::text, '-') || '|' || p_prev_hash,
    (select string_agg(
        'L|' || (x ->> 'line_no') || '|' || public.ledger_escape(x ->> 'account_code') || '|'
          || (x ->> 'debit') || '|' || (x ->> 'credit') || '|'
          || coalesce(x ->> 'partner_id', '-') || '|'
          || coalesce(public.ledger_escape(x ->> 'vat_code'), '-') || '|'
          || coalesce(x ->> 'vat_role', '-'),
        chr(10) order by (x ->> 'line_no')::int)
     from jsonb_array_elements(p_lines) as x));
$$;

create function public.ledger_hash(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_text, 'UTF8')), 'hex');
$$;

-- ---------------------------------------------------------------------------
-- ledger_post_entry: the only way into the journal. One transaction: if a step fails, nothing is
-- written. Internal: users have no EXECUTE on it, because it trusts p_source and p_reversal_of.
-- post_entry (below) is the door for users; reverse_entry, correct_entry and later post_invoice,
-- post_draft and the month's automatic entries call this function directly.
-- ---------------------------------------------------------------------------
create function public.ledger_post_entry(
  p_company_id  uuid,
  p_entry_date  date,
  p_description text,
  p_lines       jsonb,
  p_source      text,
  p_source_id   uuid default null,
  p_reversal_of uuid default null,
  p_document_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user         uuid := public.current_user_id();
  v_line         record;
  v_debit_text   text;
  v_credit_text  text;
  v_debit        numeric;
  v_credit       numeric;
  v_total_debit  numeric := 0;
  v_total_credit numeric := 0;
  v_account_code text;
  v_partner_id   uuid;
  v_vat_code_id  uuid;
  v_vat_code     text;
  v_lines        jsonb := '[]'::jsonb;  -- the checked lines, in order, with what the hash needs
  v_period_id    uuid;
  v_period_state text;
  v_seq          bigint;
  v_year_no      bigint;
  v_prev_hash    text;
  v_entry_no     text;
  v_hash         text;
  v_entry_id     uuid := gen_random_uuid();
begin
  -- 1. The caller has the role admin or accountant in the company
  if coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;

  -- 2. At least 2 lines
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'KX002';
  end if;

  for v_line in
    select e.value as l, e.ordinality::int as line_no
    from jsonb_array_elements(p_lines) with ordinality as e(value, ordinality)
  loop
    -- 3. A debit or a credit above zero, never both, at most 2 decimals. The text is checked before
    -- the cast: 'NaN', 'Infinity' and '1e20' are numbers to PostgreSQL, and NaN even counts as
    -- above zero and equal to itself. At most 16 digits before the point, as numeric(18,2) allows.
    v_debit_text := coalesce(nullif(v_line.l ->> 'debit', ''), '0');
    v_credit_text := coalesce(nullif(v_line.l ->> 'credit', ''), '0');
    if v_debit_text !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' or v_credit_text !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' then
      raise exception 'KX007';
    end if;
    v_debit := v_debit_text::numeric;
    v_credit := v_credit_text::numeric;
    if (v_debit > 0) = (v_credit > 0) then
      raise exception 'KX007';
    end if;

    -- 4. The account belongs to the company, is active, and is a posting account
    v_account_code := null;
    begin
      select a.code into v_account_code
      from public.accounts a
      where a.id = (v_line.l ->> 'account_id')::uuid
        and a.company_id = p_company_id and a.is_active and a.is_postable;
    exception when invalid_text_representation then
      v_account_code := null;
    end;
    if v_account_code is null then
      raise exception 'KX003';
    end if;

    -- The partner and the VAT code are checked by the foreign keys when the line is inserted
    v_partner_id := nullif(v_line.l ->> 'partner_id', '')::uuid;
    v_vat_code_id := nullif(v_line.l ->> 'vat_code_id', '')::uuid;
    v_vat_code := (select c.code from public.vat_codes c where c.id = v_vat_code_id);

    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
    v_lines := v_lines || jsonb_build_object(
      'line_no', v_line.line_no,
      'account_id', (v_line.l ->> 'account_id')::uuid,
      'account_code', v_account_code,
      'partner_id', v_partner_id,
      'debit', (v_debit::numeric(18,2))::text,
      'credit', (v_credit::numeric(18,2))::text,
      'description', v_line.l ->> 'description',
      'vat_code_id', v_vat_code_id,
      'vat_code', v_vat_code,
      'vat_role', v_line.l ->> 'vat_role');
  end loop;

  -- 5. Total debit = total credit
  if v_total_debit <> v_total_credit then
    raise exception 'KX001';
  end if;

  -- 6. The period of the date exists and is open
  select p.id, p.status into v_period_id, v_period_state
  from public.periods p
  where p.company_id = p_company_id
    and p.year = extract(year from p_entry_date)::int
    and p.month = extract(month from p_entry_date)::int;
  if v_period_id is null then
    raise exception 'KX005';
  end if;
  if v_period_state <> 'open' then
    raise exception 'KX004';
  end if;

  -- 6a. The VAT lock (KX013) comes with vat_returns, step 8 of #73.

  -- 6b. Not posted before
  if p_source_id is not null and exists (
       select 1 from public.journal_entries j
       where j.company_id = p_company_id and j.source = p_source and j.source_id = p_source_id) then
    raise exception 'KX010';
  end if;

  -- 7. Lock the company's chain head, so the postings of one company take turns
  insert into public.chain_heads (company_id) values (p_company_id) on conflict (company_id) do nothing;
  select h.last_seq, h.last_hash into v_seq, v_prev_hash
  from public.chain_heads h
  where h.company_id = p_company_id
  for update;

  -- 8. The next numbers, without gaps: seq runs on for the chain, the entry number restarts each
  -- year of the entry date. Both move under the lock of step 7.
  v_seq := v_seq + 1;
  insert into public.entry_counters as c (company_id, year, last_no)
  values (p_company_id, extract(year from p_entry_date)::int, 1)
  on conflict (company_id, year) do update set last_no = c.last_no + 1
  returning c.last_no into v_year_no;
  v_entry_no := 'RK-' || extract(year from p_entry_date)::int || '-'
    || lpad(v_year_no::text, greatest(4, length(v_year_no::text)), '0');

  -- 10. The hash of the entry and the previous hash (format v2)
  v_hash := public.ledger_hash(public.ledger_canonical_text(
    p_company_id, v_seq, v_entry_no, p_entry_date, p_description, p_reversal_of, v_prev_hash, v_lines));

  -- 9. Insert the entry and its lines. A second reversal of the same entry, or a second
  -- posting of the same source, hits a unique index: that is KX010 too.
  begin
    insert into public.journal_entries (id, company_id, period_id, seq, entry_no, entry_date, description,
      source, source_id, reversal_of, document_id, prev_hash, hash, posted_by)
    values (v_entry_id, p_company_id, v_period_id, v_seq, v_entry_no, p_entry_date, p_description,
      p_source, p_source_id, p_reversal_of, p_document_id, v_prev_hash, v_hash, v_user);
  exception when unique_violation then
    raise exception 'KX010';
  end;

  insert into public.journal_lines (entry_id, company_id, line_no, account_id, partner_id, debit, credit,
    description, vat_code_id, vat_role)
  select v_entry_id, p_company_id, (x ->> 'line_no')::int, (x ->> 'account_id')::uuid,
    (x ->> 'partner_id')::uuid, (x ->> 'debit')::numeric, (x ->> 'credit')::numeric,
    x ->> 'description', (x ->> 'vat_code_id')::uuid, x ->> 'vat_role'
  from jsonb_array_elements(v_lines) as x;

  update public.chain_heads
  set last_seq = v_seq, last_hash = v_hash
  where company_id = p_company_id;

  -- 11. Add the amounts to the balances, in account order so two postings can't deadlock
  insert into public.account_balances (company_id, account_id, period_id, debit, credit)
  select p_company_id, (x ->> 'account_id')::uuid, v_period_id,
    sum((x ->> 'debit')::numeric), sum((x ->> 'credit')::numeric)
  from jsonb_array_elements(v_lines) as x
  group by (x ->> 'account_id')::uuid
  order by (x ->> 'account_id')::uuid
  on conflict (company_id, account_id, period_id) do update
    set debit = public.account_balances.debit + excluded.debit,
        credit = public.account_balances.credit + excluded.credit;

  -- 12. One row in the audit log
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_company_id, v_user, 'user', 'post', 'journal_entries', v_entry_id,
    jsonb_build_object('entry_no', v_entry_no, 'source', p_source, 'reversal_of', p_reversal_of));

  return v_entry_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- post_entry: the door for users. A user posts only manual and opening entries, never a reversal
-- or an entry that claims to come from an invoice, the bank or the month's automatic postings:
-- those come from their own functions, which call ledger_post_entry. Otherwise a user could mark
-- an entry as reversed, or an invoice as posted, and block the real one for good (KX006).
-- ---------------------------------------------------------------------------
create function public.post_entry(
  p_company_id  uuid,
  p_entry_date  date,
  p_description text,
  p_lines       jsonb,
  p_source      text default 'manual',
  p_source_id   uuid default null,
  p_reversal_of uuid default null,
  p_document_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_source, '') not in ('manual', 'opening') or p_reversal_of is not null then
    raise exception 'KX006';
  end if;
  return public.ledger_post_entry(p_company_id, p_entry_date, p_description, p_lines,
    p_source, p_source_id, null, p_document_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- reverse_entry: the same lines with debit and credit swapped, in an open month. The original
-- never changes, and an entry is reversed at most once.
-- ---------------------------------------------------------------------------
create function public.reverse_entry(p_entry_id uuid, p_entry_date date, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry record;
  v_lines jsonb;
begin
  select e.company_id, e.entry_no, e.document_id into v_entry
  from public.journal_entries e
  where e.id = p_entry_id;
  -- An unknown entry and an entry of another company look the same to the caller
  if v_entry.company_id is null
     or coalesce(public.company_role(v_entry.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;

  select jsonb_agg(jsonb_build_object(
      'account_id', l.account_id, 'partner_id', l.partner_id,
      'debit', l.credit::text, 'credit', l.debit::text, 'description', l.description,
      'vat_code_id', l.vat_code_id, 'vat_role', l.vat_role) order by l.line_no)
  into v_lines
  from public.journal_lines l
  where l.entry_id = p_entry_id;

  return public.ledger_post_entry(
    v_entry.company_id, p_entry_date,
    'Stornim i ' || v_entry.entry_no || coalesce(': ' || nullif(btrim(p_reason), ''), ''),
    v_lines, 'reversal', null, p_entry_id, v_entry.document_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- correct_entry: "Kam gabuar". The reversal and the corrected entry in one transaction, on the
-- original's date. The reversal points to the original through reversal_of, and the corrected
-- entry points to that reversal through source_id. The reversal's id is made here, so nobody can
-- take it in advance with a manual entry and block the correction. Returns the corrected entry.
-- ---------------------------------------------------------------------------
create function public.correct_entry(p_entry_id uuid, p_new_lines jsonb, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry       record;
  v_reversal_id uuid;
begin
  select e.company_id, e.entry_date, e.description, e.document_id into v_entry
  from public.journal_entries e
  where e.id = p_entry_id;
  if v_entry.company_id is null
     or coalesce(public.company_role(v_entry.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;

  v_reversal_id := public.reverse_entry(p_entry_id, v_entry.entry_date, p_reason);
  return public.ledger_post_entry(
    v_entry.company_id, v_entry.entry_date, v_entry.description, p_new_lines,
    'manual', v_reversal_id, null, v_entry.document_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- verify_chain: rebuilds every hash in order. Returns the first seq that doesn't match, or null.
-- ---------------------------------------------------------------------------
create function public.verify_chain(p_company_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_entry    record;
  v_lines    jsonb;
  v_prev     text := repeat('0', 64);
  v_expected bigint := 1;
begin
  if public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;

  for v_entry in
    select * from public.journal_entries e where e.company_id = p_company_id order by e.seq
  loop
    if v_entry.seq <> v_expected or v_entry.prev_hash <> v_prev then
      return v_entry.seq;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
        'line_no', l.line_no, 'account_code', a.code, 'partner_id', l.partner_id,
        'debit', l.debit::text, 'credit', l.credit::text,
        'vat_code', c.code, 'vat_role', l.vat_role)), '[]'::jsonb)
    into v_lines
    from public.journal_lines l
    join public.accounts a on a.id = l.account_id
    left join public.vat_codes c on c.id = l.vat_code_id
    where l.entry_id = v_entry.id;

    if public.ledger_hash(public.ledger_canonical_text(
         v_entry.company_id, v_entry.seq, v_entry.entry_no, v_entry.entry_date, v_entry.description,
         v_entry.reversal_of, v_entry.prev_hash, v_lines)) <> v_entry.hash then
      return v_entry.seq;
    end if;

    v_prev := v_entry.hash;
    v_expected := v_expected + 1;
  end loop;

  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights
-- ---------------------------------------------------------------------------
alter function public.ledger_escape(text) owner to ledger_owner;
alter function public.ledger_canonical_text(uuid, bigint, text, date, text, uuid, text, jsonb) owner to ledger_owner;
alter function public.ledger_hash(text) owner to ledger_owner;
alter function public.ledger_post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid) owner to ledger_owner;
alter function public.post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid) owner to ledger_owner;
alter function public.reverse_entry(uuid, date, text) owner to ledger_owner;
alter function public.correct_entry(uuid, jsonb, text) owner to ledger_owner;
alter function public.verify_chain(uuid) owner to ledger_owner;

-- The internal functions: no EXECUTE for anyone but their owner. Supabase gives service_role
-- EXECUTE on new functions by default, so it loses it here too.
revoke all on function public.ledger_escape(text) from public, anon, authenticated, service_role;
revoke all on function public.ledger_canonical_text(uuid, bigint, text, date, text, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.ledger_hash(text) from public, anon, authenticated, service_role;
revoke all on function public.ledger_post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.current_user_id() from service_role;
revoke all on function public.post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid) from public, anon;
revoke all on function public.reverse_entry(uuid, date, text) from public, anon;
revoke all on function public.correct_entry(uuid, jsonb, text) from public, anon;
revoke all on function public.verify_chain(uuid) from public, anon;

grant execute on function public.post_entry(uuid, date, text, jsonb, text, uuid, uuid, uuid) to authenticated;
grant execute on function public.reverse_entry(uuid, date, text) to authenticated;
grant execute on function public.correct_entry(uuid, jsonb, text) to authenticated;
grant execute on function public.verify_chain(uuid) to authenticated;
