-- Kontix #178: seal a month (minimal). seal_period stores who sealed, when and why, the chain head
-- (checkpoint_hash) and the month hash (notes/architecture.md, sections 7 and 8). After it, nothing
-- can be posted into the month (KX004). The close checklist (KX009) and reopening come later.

-- month_hash: SHA-256 over the hashes of the month's own entries, in seq order, joined with \n. The
-- chain runs across months and two months can be open at once, so only this proves one month.
alter table public.periods
  add column month_hash text check (month_hash ~ '^[0-9a-f]{64}$');

-- ---------------------------------------------------------------------------
-- No entry in a sealed month, checked again when the row is written. ledger_post_entry reads the
-- period's status before it takes the chain head lock, so a seal that commits in between would
-- otherwise let one posting through. This check runs after that lock, and seal_period takes the
-- same lock, so a seal and a posting of one company take turns.
-- ---------------------------------------------------------------------------
create function public.reject_entry_in_sealed_period()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select p.status from public.periods p where p.id = new.period_id) = 'sealed' then
    raise exception 'KX004';
  end if;
  return new;
end;
$$;
revoke all on function public.reject_entry_in_sealed_period() from public, anon, authenticated, service_role;

create trigger journal_entries_period_open
  before insert on public.journal_entries
  for each row execute function public.reject_entry_in_sealed_period();

-- ---------------------------------------------------------------------------
-- seal_period(period_id, reason) returns the month hash.
-- Errors: KX006 not admin or accountant of the company (the owner can't seal), or an unknown month;
-- KX004 already sealed; KX008 an earlier month of the company is still open; 22023 no reason.
-- ---------------------------------------------------------------------------
create function public.seal_period(p_period_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company    uuid;
  v_period     public.periods;
  v_checkpoint text;
  v_month_hash text;
begin
  select p.company_id into v_company from public.periods p where p.id = p_period_id;
  if v_company is null or coalesce(public.company_role(v_company), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a reason is required' using errcode = 'invalid_parameter_value';
  end if;

  -- The chain head first, as ledger_post_entry takes it: no entry is written while the month is sealed.
  insert into public.chain_heads (company_id) values (v_company) on conflict (company_id) do nothing;
  select h.last_hash into v_checkpoint from public.chain_heads h where h.company_id = v_company for update;

  select p.* into v_period from public.periods p where p.id = p_period_id for update;
  if v_period.status = 'sealed' then
    raise exception 'KX004';
  end if;
  if exists (select 1 from public.periods p
             where p.company_id = v_company and p.status = 'open'
               and (p.year < v_period.year or (p.year = v_period.year and p.month < v_period.month))) then
    raise exception 'KX008';
  end if;

  select encode(sha256(convert_to(coalesce(string_agg(e.hash, chr(10) order by e.seq), ''), 'UTF8')), 'hex')
    into v_month_hash
  from public.journal_entries e
  where e.company_id = v_company and e.period_id = v_period.id;

  update public.periods
  set status = 'sealed', sealed_by = public.current_user_id(), sealed_at = now(), seal_reason = btrim(p_reason),
      checkpoint_hash = v_checkpoint, month_hash = v_month_hash
  where id = v_period.id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_company, public.current_user_id(), 'user', 'seal', 'periods', v_period.id,
    jsonb_build_object('year', v_period.year, 'month', v_period.month, 'month_hash', v_month_hash));

  return v_month_hash;
end;
$$;

alter function public.seal_period(uuid, text) owner to ledger_owner;
revoke all on function public.seal_period(uuid, text) from public, anon, service_role;
grant execute on function public.seal_period(uuid, text) to authenticated;
