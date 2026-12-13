-- Kontix #214, part 2: the owner's replies to an AI draft and the warnings before "Po".
--
-- 1. reject_draft ("Jo"): the owner may now discard a draft too. Nothing is posted; the draft is kept,
--    frozen, and its document rejected, as before. Everything else is as in 20261118100200_draft_functions.sql.
-- 2. draft_check(draft): what the card shows before "Po", read as the user (row security decides what
--    is seen), so it gives nothing new to anyone:
--    - the supplier the draft names: a partner on a line, the draft's partner, else the company's partner
--      with the 9-digit NUI the AI read, else the one with exactly that name;
--    - warnings, never a block: the same bill already posted or waiting in another draft ("duplicate":
--      the same supplier and total, and the same bill number, or the same date when a number is
--      missing), a VAT rate that does not fit the category ("vat_rate"), a supplier without a NUI
--      ("no_nui"), and a total more than 3 times the supplier's usual ("unusual_amount": the average
--      of its last 5 entries, once it has at least 3);
--    - for "Pse?": the AI's reason and the supplier's last 3 entries.
--    The texts are the app's; this returns codes and figures only.

-- ---------------------------------------------------------------------------
-- reject_draft: "Jo" for the owner as well as the admin and the accountant.
-- ---------------------------------------------------------------------------
create or replace function public.reject_draft(p_draft_id uuid)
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
     or coalesce(public.company_role(v_draft.company_id), '') not in ('owner', 'admin', 'accountant') then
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
-- draft_check(p_draft_id): {"supplier": {id, name, nui} | null, "total": "118.00" | null,
--   "warnings": [{"code": ..., ...figures}], "reason": text | null,
--   "last_entries": [{entry_no, entry_date, total, account_code, account_name_sq, account_name_en}]}.
-- KX006 when the user can't see the draft. Security invoker: the user's own row security applies.
-- ---------------------------------------------------------------------------
create function public.draft_check(p_draft_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_draft     public.entry_drafts;
  v_fields    jsonb;
  v_nui       text;
  v_name      text;
  v_doc       text;
  v_total     numeric;
  v_partner   public.partners;
  v_warnings  jsonb := '[]'::jsonb;
  v_last      jsonb;
  v_entries   jsonb := '[]'::jsonb;
  v_dup       jsonb;
  v_expected  text;
  v_category  text;
  v_found     text[];
  v_count     int;
  v_usual     numeric;
begin
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id;
  if v_draft.id is null then
    raise exception 'KX006';
  end if;
  v_fields := coalesce(v_draft.ai_fields -> 'fields', '{}'::jsonb);
  v_nui := regexp_replace(coalesce(v_fields ->> 'supplier_nui', ''), '\s', '', 'g');
  if v_nui !~ '^\d{9}$' then
    v_nui := null;
  end if;
  v_name := nullif(btrim(coalesce(v_fields ->> 'supplier_name', '')), '');
  v_doc := nullif(btrim(coalesce(v_fields ->> 'document_number', '')), '');

  -- The total: the draft's debits, else the total the AI read when it left no lines.
  select nullif(sum(l.debit), 0) into v_total from public.entry_draft_lines l where l.draft_id = p_draft_id;
  if v_total is null and btrim(coalesce(v_fields ->> 'total_gross', '')) ~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' then
    v_total := btrim(v_fields ->> 'total_gross')::numeric;
  end if;

  -- The supplier
  select p.* into v_partner from public.partners p
  where p.company_id = v_draft.company_id
    and p.id = coalesce((select l.partner_id from public.entry_draft_lines l
                         where l.draft_id = p_draft_id and l.partner_id is not null order by l.line_no limit 1),
                        v_draft.partner_id);
  if v_partner.id is null and v_nui is not null then
    select p.* into v_partner from public.partners p where p.company_id = v_draft.company_id and p.nui = v_nui;
  end if;
  if v_partner.id is null and v_name is not null then
    select p.* into v_partner from public.partners p
    where p.company_id = v_draft.company_id and btrim(p.name) = v_name order by p.created_at, p.id limit 1;
  end if;

  -- The supplier's entries, newest first: posted, not a reversal and not reversed. doc_no is the bill's
  -- number as the AI read it, when the entry came from a draft.
  if v_partner.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('entry_no', e.entry_no, 'entry_date', e.entry_date,
             'total', t.total::numeric(18,2)::text, 'account_code', a.code, 'account_name_sq', a.name_sq, 'account_name_en', a.name_en,
             'doc_no', nullif(btrim(coalesce(pd.ai_fields -> 'fields' ->> 'document_number', '')), ''))
             order by e.seq desc), '[]'::jsonb)
    into v_entries
    from public.journal_entries e
    cross join lateral (select sum(l.debit) as total from public.journal_lines l where l.entry_id = e.id) t
    left join lateral (select l.account_id from public.journal_lines l where l.entry_id = e.id and l.debit > 0
                       order by l.debit desc, l.line_no limit 1) big on true
    left join public.accounts a on a.id = big.account_id
    left join public.entry_drafts pd on pd.entry_id = e.id and pd.company_id = e.company_id
    where e.company_id = v_draft.company_id and e.source <> 'reversal'
      and exists (select 1 from public.journal_lines l where l.entry_id = e.id and l.partner_id = v_partner.id)
      and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      and e.id is distinct from v_draft.entry_id;
  end if;

  -- Duplicate: the same bill again. The same supplier and total, and the same bill number when both are
  -- known, else the same date (so the same rent every month is not a duplicate). First among the posted
  -- entries, else among the other drafts still waiting (supplier by partner, NUI or exact name).
  if v_total is not null then
    select y.x into v_dup from jsonb_array_elements(v_entries) as y (x)
    where (y.x ->> 'total')::numeric = v_total
      and case when v_doc is not null and y.x ->> 'doc_no' is not null then y.x ->> 'doc_no' = v_doc
               else (y.x ->> 'entry_date')::date = v_draft.entry_date end
    limit 1;
    if v_dup is not null then
      v_warnings := v_warnings || jsonb_build_object('code', 'duplicate', 'entry_no', v_dup ->> 'entry_no', 'entry_date', v_dup ->> 'entry_date');
    elsif exists (
      select 1 from public.entry_drafts d
      where d.company_id = v_draft.company_id and d.id <> v_draft.id and d.status = 'draft'
        and coalesce(nullif((select sum(l.debit) from public.entry_draft_lines l where l.draft_id = d.id), 0),
                     case when btrim(coalesce(d.ai_fields -> 'fields' ->> 'total_gross', '')) ~ '^[0-9]{1,16}(\.[0-9]{1,2})?$'
                          then btrim(d.ai_fields -> 'fields' ->> 'total_gross')::numeric end) = v_total
        and case when v_doc is not null and nullif(btrim(coalesce(d.ai_fields -> 'fields' ->> 'document_number', '')), '') is not null
                 then btrim(d.ai_fields -> 'fields' ->> 'document_number') = v_doc
                 else d.entry_date = v_draft.entry_date end
        and ((v_partner.id is not null and (d.partner_id = v_partner.id or exists (
                select 1 from public.entry_draft_lines l where l.draft_id = d.id and l.partner_id = v_partner.id)))
             or (v_nui is not null and regexp_replace(coalesce(d.ai_fields -> 'fields' ->> 'supplier_nui', ''), '\s', '', 'g') = v_nui)
             or (v_name is not null and btrim(coalesce(d.ai_fields -> 'fields' ->> 'supplier_name', '')) = v_name))) then
      v_warnings := v_warnings || jsonb_build_object('code', 'duplicate', 'entry_no', null, 'entry_date', null);
    end if;
  end if;

  -- The VAT rate against the category: the rates on the VAT lines, and the category's usual rate.
  if v_draft.category_id is not null then
    select c.label_sq, v.vat_rate_code into v_category, v_expected
    from public.categories c left join public.vat_codes v on v.id = c.default_vat_code_id
    where c.id = v_draft.category_id and c.company_id = v_draft.company_id;
    select array_agg(distinct v.vat_rate_code order by v.vat_rate_code) into v_found
    from public.entry_draft_lines l join public.vat_codes v on v.id = l.vat_code_id
    where l.draft_id = p_draft_id and l.vat_role = 'tax' and v.vat_rate_code is not null;
    if v_category is not null and v_found is not null
       and (v_expected is null or v_found <> array[v_expected]) then
      v_warnings := v_warnings || jsonb_build_object('code', 'vat_rate', 'category', v_category,
        'expected', v_expected, 'found', to_jsonb(v_found));
    end if;
  end if;

  -- A supplier without a NUI: the partner has none, or no partner and the AI read none.
  if (v_partner.id is not null and v_partner.nui is null)
     or (v_partner.id is null and v_nui is null and v_name is not null) then
    v_warnings := v_warnings || jsonb_build_object('code', 'no_nui', 'supplier', coalesce(v_partner.name, v_name));
  end if;

  -- Far above the usual: more than 3 times the average of the last 5 entries, from the 3rd entry on.
  if v_total is not null then
    select count(*), round(avg((x ->> 'total')::numeric), 2) into v_count, v_usual
    from jsonb_array_elements(v_entries) with ordinality as y (x, n) where y.n <= 5;
    if v_count >= 3 and v_total > 3 * v_usual then
      v_warnings := v_warnings || jsonb_build_object('code', 'unusual_amount', 'total', v_total::numeric(18,2)::text,
        'usual', v_usual::numeric(18,2)::text);
    end if;
  end if;

  select coalesce(jsonb_agg(y.x - 'doc_no' order by y.n), '[]'::jsonb) into v_last
  from jsonb_array_elements(v_entries) with ordinality as y (x, n) where y.n <= 3;

  return jsonb_build_object(
    'supplier', case when v_partner.id is null then null
                     else jsonb_build_object('id', v_partner.id, 'name', v_partner.name, 'nui', v_partner.nui) end,
    'total', v_total::numeric(18,2)::text,
    'warnings', v_warnings,
    'reason', v_draft.reason,
    'last_entries', v_last);
end;
$$;

revoke all on function public.draft_check(uuid) from public, anon, service_role;
grant execute on function public.draft_check(uuid) to authenticated;
