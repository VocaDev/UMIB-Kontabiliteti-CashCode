-- Kontix #108, part 3: the draft functions the app calls (contract of #116, PR #142).
-- save_draft writes a draft as the user; post_draft, reject_draft and approve_drafts are owned by
-- ledger_owner, because post_draft posts through ledger_post_entry. Only admin and accountant.
-- Errors are 'KXnnn' codes (architecture.md section 13). KX014 is new: a draft that isn't "safe"
-- can't be approved in bulk, only on its own with post_draft.

-- ---------------------------------------------------------------------------
-- save_draft(p_draft jsonb) returns the draft id. id null = a new manual or opening draft; an id =
-- replace that draft's fields and lines while it is still a draft (KX010 otherwise). A changed AI
-- draft keeps source 'ai' and is marked changed ("Ndrysho"). Debit and credit = post_draft's job.
-- ---------------------------------------------------------------------------
create function public.save_draft(p_draft jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_id      uuid := nullif(p_draft ->> 'id', '')::uuid;
  v_company uuid := nullif(p_draft ->> 'company_id', '')::uuid;
  v_source  text := coalesce(nullif(p_draft ->> 'source', ''), 'manual');
  v_old     public.entry_drafts;
  v_line    record;
  v_debit   text;
  v_credit  text;
begin
  if v_user is null or coalesce(public.company_role(v_company), '') not in ('admin', 'accountant') then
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
    if v_old.status <> 'draft' then
      raise exception 'KX010';
    end if;
    update public.entry_drafts
    set entry_date  = (p_draft ->> 'entry_date')::date,
        description = btrim(p_draft ->> 'description'),
        document_id = nullif(p_draft ->> 'document_id', '')::uuid,
        partner_id  = nullif(p_draft ->> 'partner_id', '')::uuid,
        category_id = nullif(p_draft ->> 'category_id', '')::uuid,
        changed     = v_old.changed or v_old.source = 'ai'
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

-- ---------------------------------------------------------------------------
-- post_draft(p_draft_id) returns the new journal entry id. Reads the saved lines (never a
-- parameter), posts with source_id = the draft id, so a second post is KX010 even without the
-- status check, then keeps and freezes the draft. An AI draft gets an approval row in
-- ai_decisions; its document is done. KX001 to KX007 come from ledger_post_entry unchanged.
-- ---------------------------------------------------------------------------
create function public.post_draft(p_draft_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := public.current_user_id();
  v_draft public.entry_drafts;
  v_lines jsonb;
  v_entry uuid;
begin
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id for update;
  if v_draft.id is null
     or coalesce(public.company_role(v_draft.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_draft.status <> 'draft' then
    raise exception 'KX010';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'account_id', l.account_id, 'partner_id', l.partner_id,
      'debit', l.debit::text, 'credit', l.credit::text, 'description', l.description,
      'vat_code_id', l.vat_code_id, 'vat_role', l.vat_role) order by l.line_no), '[]'::jsonb)
  into v_lines
  from public.entry_draft_lines l
  where l.draft_id = p_draft_id;

  v_entry := public.ledger_post_entry(v_draft.company_id, v_draft.entry_date, v_draft.description, v_lines,
    v_draft.source, v_draft.id, null, v_draft.document_id);

  update public.entry_drafts
  set status = 'posted', entry_id = v_entry, posted_by = v_user, posted_at = now()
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

-- ---------------------------------------------------------------------------
-- reject_draft(p_draft_id): a draft that won't be posted. Kept, frozen, and its document rejected.
-- ---------------------------------------------------------------------------
create function public.reject_draft(p_draft_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft public.entry_drafts;
begin
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id for update;
  if v_draft.id is null
     or coalesce(public.company_role(v_draft.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_draft.status <> 'draft' then
    raise exception 'KX010';
  end if;

  update public.entry_drafts set status = 'rejected' where id = p_draft_id;
  if v_draft.document_id is not null then
    update public.documents set status = 'rejected'
    where id = v_draft.document_id and company_id = v_draft.company_id;
  end if;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id)
  values (v_draft.company_id, public.current_user_id(), 'user', 'reject', 'entry_drafts', p_draft_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- approve_drafts(p_draft_ids): bulk approval of "safe" drafts. Each draft posts in its own
-- sub-transaction, so one bad draft doesn't block the others. Returns only the failed ones, with
-- their code (KX006 not yours, KX014 not safe, KX010 already posted, KX001 to KX007 from posting).
-- ---------------------------------------------------------------------------
create function public.approve_drafts(p_draft_ids uuid[])
returns table (draft_id uuid, code text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id      uuid;
  v_company uuid;
  v_grp     text;
begin
  for v_id in
    select x from unnest(coalesce(p_draft_ids, '{}'::uuid[])) with ordinality as u(x, n)
    where x is not null group by x order by min(n)
  loop
    begin
      select d.company_id, d.grp into v_company, v_grp from public.entry_drafts d where d.id = v_id;
      if v_company is null
         or coalesce(public.company_role(v_company), '') not in ('admin', 'accountant') then
        raise exception 'KX006';
      end if;
      if v_grp is distinct from 'safe' then
        raise exception 'KX014';
      end if;
      perform public.post_draft(v_id);
    exception when others then
      draft_id := v_id;
      code := coalesce(substring(sqlerrm from 'KX[0-9]{3}'), 'failed');
      return next;
    end;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights. ledger_owner reads and moves drafts, writes the approval rows and marks
-- documents; it is already the only writer of the journal.
-- ---------------------------------------------------------------------------
grant select, update on public.entry_drafts to ledger_owner;
grant select on public.entry_draft_lines to ledger_owner;
grant select, insert on public.ai_decisions to ledger_owner;
grant select, update (status) on public.documents to ledger_owner;
create policy "ledger functions" on public.entry_drafts
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.entry_draft_lines
  for select to ledger_owner using (true);
create policy "ledger functions" on public.ai_decisions
  for all to ledger_owner using (true) with check (true);
create policy "ledger functions" on public.documents
  for all to ledger_owner using (true) with check (true);

alter function public.post_draft(uuid) owner to ledger_owner;
alter function public.reject_draft(uuid) owner to ledger_owner;
alter function public.approve_drafts(uuid[]) owner to ledger_owner;

revoke all on function public.save_draft(jsonb) from public, anon, service_role;
revoke all on function public.post_draft(uuid) from public, anon, service_role;
revoke all on function public.reject_draft(uuid) from public, anon, service_role;
revoke all on function public.approve_drafts(uuid[]) from public, anon, service_role;
grant execute on function public.save_draft(jsonb) to authenticated;
grant execute on function public.post_draft(uuid) to authenticated;
grant execute on function public.reject_draft(uuid) to authenticated;
grant execute on function public.approve_drafts(uuid[]) to authenticated;
