-- Kontix #214, part 1: an approved AI document puts its supplier on the entry. The worker matches the
-- supplier by NUI only (find_supplier), so a bill from a supplier that isn't in Partnerët posted its
-- payable with no partner: Shpenzimet showed nothing to pay while 4010 had the amount.
--
-- post_draft now, for an AI draft whose lines carry no partner, takes the supplier the document names
-- (ai_fields.fields.supplier_nui and supplier_name, as the worker read them) and:
--   1. finds the company's partner with that NUI, else the one with exactly that name;
--   2. else creates it (kind supplier, the NUI only when it is 9 digits), and writes it in the audit log;
--   3. puts it on every line of the entry (as #184 does for a hand-written one) and on the draft.
-- A customer found this way becomes "both", so it shows among the suppliers too. A draft that already
-- has a partner on a line, a manual draft, and a document with no supplier name or NUI are unchanged.
-- Everything else in post_draft is as in 20261118100200_draft_functions.sql.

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
  if v_draft.id is null
     or coalesce(public.company_role(v_draft.company_id), '') not in ('admin', 'accountant') then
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

-- ledger_owner may now add a supplier and widen a customer to "both", and nothing else on partners.
grant insert (company_id, name, nui, kind) on public.partners to ledger_owner;
grant update (kind) on public.partners to ledger_owner;
create policy "ledger adds suppliers" on public.partners
  for insert to ledger_owner with check (kind = 'supplier');
create policy "ledger widens a customer" on public.partners
  for update to ledger_owner using (kind = 'customer') with check (kind = 'both');

-- create or replace keeps the owner and the rights; they are restated so this file reads on its own.
alter function public.post_draft(uuid) owner to ledger_owner;
revoke all on function public.post_draft(uuid) from public, anon, service_role;
grant execute on function public.post_draft(uuid) to authenticated;
