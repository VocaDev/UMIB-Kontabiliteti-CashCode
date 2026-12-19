-- Kontix #214: approve_drafts locks the drafts before it reads their group.
-- Until now it read grp without a lock. An owner who saved "Ndrysho" in between moved the draft from "safe"
-- to "decide" (20261218125000_owner_drafts.sql), and it was still posted with the others.
--
-- All the drafts are locked first, in the order of their ids, before anything is posted. post_draft takes
-- the draft and then the company's chain head, so a draft locked after the first posting would be waited for
-- while holding the chain head: a deadlock with a single "Po" on that draft. save_draft and reject_draft lock one
-- draft and never the chain head. Only drafts of companies where the caller may approve are locked: nobody
-- holds up another company's drafts.
--
-- The rest is as in 20261118100200_draft_functions.sql. create or replace keeps the owner and the rights.
create or replace function public.approve_drafts(p_draft_ids uuid[])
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
  -- A save that is under way ends first; the loop below then reads the group it left (#214)
  perform 1 from public.entry_drafts d
  where d.id = any (p_draft_ids) and public.company_role(d.company_id) in ('admin', 'accountant')
  order by d.id
  for update;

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
