-- Kontix #214, part 2: the owner answers "Po" and saves "Ndrysho" for what the AI read.
-- Until now only the admin and the accountant could (KX006 for the role owner), so an owner with no
-- accountant at hand could only say "Jo". The owner gets exactly these two steps, and only for AI drafts:
--   * save_draft: changes an AI draft that still waits. Not a new draft, not a manual or opening one.
--   * post_draft: posts an AI draft. Not a manual or opening one.
--   * ledger_post_entry: accepts the role owner only for the source 'ai', which only post_draft passes.
-- Still for the admin and the accountant only: post_entry, reverse_entry, post_invoice, pay_supplier_balance,
-- approve_drafts (it posts many at once) and sealing a month.
--
-- The rule is the role, not the screen: the database doesn't know the app's mode. In the CEO's screens the
-- drafts stay read-only; they are answered on Përmbledhja and Dokumentet of the own-business mode.
--
-- A changed AI draft is no longer "safe" (#374 review): save_draft sets its group to 'decide'. The AI said
-- "safe" about what it read, not about what a person wrote over it, so approve_drafts refuses it (KX014) and
-- it is approved only on its own, with post_draft.
--
-- The three functions are restated whole, as the last migration of each has them. Only the role checks
-- and the group marked #214 are new. create or replace keeps the owner and the rights of each.

-- save_draft, from 20261118100200_draft_functions.sql
create or replace function public.save_draft(p_draft jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_id      uuid := nullif(p_draft ->> 'id', '')::uuid;
  v_company uuid := nullif(p_draft ->> 'company_id', '')::uuid;
  v_role    text := coalesce(public.company_role(v_company), '');
  v_source  text := coalesce(nullif(p_draft ->> 'source', ''), 'manual');
  v_old     public.entry_drafts;
  v_line    record;
  v_debit   text;
  v_credit  text;
begin
  -- The owner may only change a draft that exists, never write a new one (#214)
  if v_user is null or not (v_role in ('admin', 'accountant') or (v_role = 'owner' and v_id is not null)) then
    raise exception 'KX006';
  end if;
  if jsonb_typeof(p_draft -> 'lines') is distinct from 'array' then
    raise exception 'KX002';
  end if;

  if v_id is null then
    if v_source not in ('manual', 'opening') then
      raise exception 'KX006';
    end if;
    insert into public.entry_drafts (company_id, source, entry_date, description, document_id, partner_id,
      category_id, created_by)
    values (v_company, v_source, (p_draft ->> 'entry_date')::date, btrim(p_draft ->> 'description'),
      nullif(p_draft ->> 'document_id', '')::uuid, nullif(p_draft ->> 'partner_id', '')::uuid,
      nullif(p_draft ->> 'category_id', '')::uuid, v_user)
    returning id into v_id;
  else
    select * into v_old from public.entry_drafts d where d.id = v_id for update;
    -- An unknown draft and a draft of another company look the same
    if v_old.id is null or v_old.company_id <> v_company then
      raise exception 'KX006';
    end if;
    -- and only one the AI wrote: the accountant's own drafts are not the owner's to change
    if v_role = 'owner' and v_old.source <> 'ai' then
      raise exception 'KX006';
    end if;
    if v_old.status <> 'draft' then
      raise exception 'KX010';
    end if;
    update public.entry_drafts
    set entry_date  = (p_draft ->> 'entry_date')::date,
        description = btrim(p_draft ->> 'description'),
        document_id = nullif(p_draft ->> 'document_id', '')::uuid,
        partner_id  = nullif(p_draft ->> 'partner_id', '')::uuid,
        category_id = nullif(p_draft ->> 'category_id', '')::uuid,
        changed     = v_old.changed or v_old.source = 'ai',
        -- A changed "safe" draft needs a person's look before it is approved with others (#214)
        grp         = case when v_old.grp = 'safe' then 'decide' else v_old.grp end
    where id = v_id;
    delete from public.entry_draft_lines where draft_id = v_id;
  end if;

  for v_line in
    select e.value as l, e.ordinality::int as line_no
    from jsonb_array_elements(p_draft -> 'lines') with ordinality as e(value, ordinality)
  loop
    -- The same text check as ledger_post_entry: no NaN, Infinity, exponents or minus signs
    v_debit := coalesce(nullif(v_line.l ->> 'debit', ''), '0');
    v_credit := coalesce(nullif(v_line.l ->> 'credit', ''), '0');
    if v_debit !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' or v_credit !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' then
      raise exception 'KX007';
    end if;
    insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit,
      description, vat_code_id, vat_role)
    values (v_id, v_company, v_line.line_no, (v_line.l ->> 'account_id')::uuid,
      nullif(v_line.l ->> 'partner_id', '')::uuid, v_debit::numeric, v_credit::numeric,
      v_line.l ->> 'description', nullif(v_line.l ->> 'vat_code_id', '')::uuid, nullif(v_line.l ->> 'vat_role', ''));
  end loop;

  return v_id;
end;
$$;

-- post_draft, from 20261207100000_ai_draft_supplier.sql
create or replace function public.post_draft(p_draft_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := public.current_user_id();
  v_draft   public.entry_drafts;
  v_lines   jsonb;
  v_entry   uuid;
  v_partner uuid;
  v_nui     text;
  v_name    text;
begin
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id for update;
  -- The owner answers "Po" to what the AI read, and posts nothing else (#214)
  if v_draft.id is null
     or not (coalesce(public.company_role(v_draft.company_id), '') in ('admin', 'accountant')
             or (v_draft.source = 'ai' and coalesce(public.company_role(v_draft.company_id), '') = 'owner')) then
    raise exception 'KX006';
  end if;
  if v_draft.status <> 'draft' then
    raise exception 'KX010';
  end if;

  -- The supplier of an AI document, when no line names a partner yet
  if v_draft.source = 'ai'
     and not exists (select 1 from public.entry_draft_lines l where l.draft_id = p_draft_id and l.partner_id is not null) then
    v_nui := regexp_replace(coalesce(v_draft.ai_fields -> 'fields' ->> 'supplier_nui', ''), '\s', '', 'g');
    if v_nui !~ '^\d{9}$' then
      v_nui := null;
    end if;
    v_name := left(nullif(btrim(coalesce(v_draft.ai_fields -> 'fields' ->> 'supplier_name', '')), ''), 200);

    if v_nui is not null then
      select p.id into v_partner from public.partners p
      where p.company_id = v_draft.company_id and p.nui = v_nui;
    end if;
    if v_partner is null and v_name is not null then
      select p.id into v_partner from public.partners p
      where p.company_id = v_draft.company_id and btrim(p.name) = v_name
      order by p.created_at, p.id limit 1;
    end if;
    if v_partner is null and v_name is not null then
      -- Two approvals of the same new supplier at once: the NUI's unique index keeps one, the other reads it.
      insert into public.partners (company_id, name, nui, kind)
      values (v_draft.company_id, v_name, v_nui, 'supplier')
      on conflict (company_id, nui) where nui is not null do nothing
      returning id into v_partner;
      if v_partner is null then
        select p.id into v_partner from public.partners p
        where p.company_id = v_draft.company_id and p.nui = v_nui;
      else
        insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
        values (v_draft.company_id, v_user, 'user', 'add_partner', 'partners', v_partner,
          jsonb_build_object('draft_id', v_draft.id, 'nui', v_nui));
      end if;
    end if;
    if v_partner is not null then
      update public.partners set kind = 'both' where id = v_partner and kind = 'customer';
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'account_id', l.account_id, 'partner_id', coalesce(l.partner_id, v_partner),
      'debit', l.debit::text, 'credit', l.credit::text, 'description', l.description,
      'vat_code_id', l.vat_code_id, 'vat_role', l.vat_role) order by l.line_no), '[]'::jsonb)
  into v_lines
  from public.entry_draft_lines l
  where l.draft_id = p_draft_id;

  v_entry := public.ledger_post_entry(v_draft.company_id, v_draft.entry_date, v_draft.description, v_lines,
    v_draft.source, v_draft.id, null, v_draft.document_id);

  update public.entry_drafts
  set status = 'posted', entry_id = v_entry, posted_by = v_user, posted_at = now(),
      partner_id = coalesce(partner_id, v_partner)
  where id = p_draft_id;

  if v_draft.source = 'ai' then
    insert into public.ai_decisions (company_id, draft_id, model_version, fields, confidence, grp, reason,
      approved_by, approved_at)
    select a.company_id, a.draft_id, a.model_version, a.fields, a.confidence, a.grp, a.reason, v_user, now()
    from public.ai_decisions a
    where a.draft_id = p_draft_id and a.approved_by is null
    order by a.created_at desc
    limit 1;
  end if;

  if v_draft.document_id is not null then
    update public.documents set status = 'done'
    where id = v_draft.document_id and company_id = v_draft.company_id;
  end if;

  return v_entry;
end;
$$;

-- ledger_post_entry, from 20261114140000_ledger_core.sql
create or replace function public.ledger_post_entry(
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
  -- 1. The caller has the role admin or accountant in the company, or is its owner approving an AI
  -- draft: only post_draft passes the source 'ai', and no user may call this function (#214).
  if coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant')
     and not (p_source = 'ai' and coalesce(public.company_role(p_company_id), '') = 'owner') then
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
