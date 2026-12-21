-- Kontix #388: a refused entry leaves no draft behind.
--
-- The forms saved a draft (save_draft) and then posted it (post_draft), in two calls. When the second one was
-- refused, for example in a month whose VAT is declared (KX013), the draft stayed, nobody saw it, and it
-- blocked the seal of the month. A reload between the two calls left one too.
--
-- record_draft(draft_id, draft) does both in one transaction: the entry is in the books, or nothing is saved.
-- The form gives the id. When an answer is lost, the same form sends the same id again and gets KX010
-- (posted already), so nothing is ever posted twice.
--
-- Errors: KX006 not the company's admin or accountant, or a draft of another company; KX010 a draft with this
-- id is posted or rejected, or its document is recorded; and every error of save_draft and post_draft, which do all the checks. No new code.
create function public.record_draft(p_draft_id uuid, p_draft jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_company uuid := nullif(p_draft ->> 'company_id', '')::uuid;
  v_draft   public.entry_drafts;
begin
  if v_user is null or p_draft_id is null
     or coalesce(public.company_role(v_company), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;

  -- The empty draft with the form's id. A second call with the same id waits here for the first one.
  insert into public.entry_drafts (id, company_id, source, entry_date, description, created_by)
  values (p_draft_id, v_company, 'manual', (p_draft ->> 'entry_date')::date, btrim(p_draft ->> 'description'), v_user)
  on conflict (id) do nothing;
  select * into v_draft from public.entry_drafts d where d.id = p_draft_id for update;
  if v_draft.company_id <> v_company then
    raise exception 'KX006';
  end if;
  -- An AI draft is answered with "Po", never through this door.
  if v_draft.status <> 'draft' or v_draft.source <> 'manual' then
    raise exception 'KX010';
  end if;

  -- "Shkruaje vetë" (#389): a document that is recorded already, by someone else meanwhile, isn't recorded twice.
  perform 1 from public.documents x
  where x.id = nullif(p_draft ->> 'document_id', '')::uuid and x.company_id = v_company for update;
  if exists (select 1 from public.documents x
             where x.id = nullif(p_draft ->> 'document_id', '')::uuid and x.company_id = v_company and x.status = 'done') then
    raise exception 'KX010';
  end if;

  perform public.save_draft(p_draft || jsonb_build_object('id', p_draft_id));
  return public.post_draft(p_draft_id);
end;
$$;
revoke all on function public.record_draft(uuid, jsonb) from public, anon, service_role;
grant execute on function public.record_draft(uuid, jsonb) to authenticated;
