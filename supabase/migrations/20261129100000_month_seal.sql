-- Kontix #178: close and seal a month (minimal). period_checklist shows what still blocks a month,
-- seal_period seals it with a reason, the checkpoint hash and the month hash (architecture.md
-- sections 7 and 8). Reopening comes later. Both functions are ledger functions, owned by ledger_owner.

-- The month hash: SHA-256 over the hashes of that month's entries only, in seq order, joined with \n.
alter table public.periods add column month_hash text check (month_hash ~ '^[0-9a-f]{64}$');

-- ---------------------------------------------------------------------------
-- Posting into a sealed month is refused (KX004) by ledger_post_entry, step 6. That check reads the
-- month before the chain-head lock, so a posting that waited on the lock while seal_period held it
-- would still go in. This trigger checks again at the insert, after the lock: the seal has committed
-- by then, and the insert sees it.
-- ---------------------------------------------------------------------------
create function public.reject_entry_in_sealed_period()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.periods p where p.id = new.period_id and p.status = 'open') then
    raise exception 'KX004';
  end if;
  return new;
end;
$$;

create trigger journal_entries_open_period
  before insert on public.journal_entries
  for each row execute function public.reject_entry_in_sealed_period();

-- ---------------------------------------------------------------------------
-- period_checklist: what still blocks the month. The screen shows it and seal_period refuses
-- unless ready is true, so both use the same rules. Every member of the company may read it.
-- ---------------------------------------------------------------------------
create function public.period_checklist(p_period_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period         record;
  v_from           date;
  v_to             date;
  v_earlier_open   int;
  v_open_drafts    int;
  v_draft_invoices int;
  v_bal_debit      numeric;
  v_bal_credit     numeric;
  v_line_debit     numeric;
  v_line_credit    numeric;
  v_balanced       boolean;
  v_chain_ok       boolean;
begin
  select p.* into v_period from public.periods p where p.id = p_period_id;
  -- An unknown month and a month of another company look the same to the caller
  if v_period.id is null or public.company_role(v_period.company_id) is null then
    raise exception 'KX006';
  end if;
  v_from := make_date(v_period.year, v_period.month, 1);
  v_to := (v_from + interval '1 month')::date;

  -- Months close in order
  select count(*) into v_earlier_open from public.periods p
  where p.company_id = v_period.company_id and p.status = 'open'
    and (p.year, p.month) < (v_period.year, v_period.month);

  -- Nothing waits to be posted in the month: no entry draft, no draft invoice
  select count(*) into v_open_drafts from public.entry_drafts d
  where d.company_id = v_period.company_id and d.status = 'draft'
    and d.entry_date >= v_from and d.entry_date < v_to;
  select count(*) into v_draft_invoices from public.invoices i
  where i.company_id = v_period.company_id and i.status = 'draft'
    and i.issue_date >= v_from and i.issue_date < v_to;

  -- The trial balance of the month: debit = credit, and the stored balances equal the journal lines
  select coalesce(sum(b.debit), 0), coalesce(sum(b.credit), 0) into v_bal_debit, v_bal_credit
  from public.account_balances b
  where b.company_id = v_period.company_id and b.period_id = v_period.id;
  select coalesce(sum(l.debit), 0), coalesce(sum(l.credit), 0) into v_line_debit, v_line_credit
  from public.journal_entries e
  join public.journal_lines l on l.entry_id = e.id
  where e.company_id = v_period.company_id and e.period_id = v_period.id;
  v_balanced := v_bal_debit = v_bal_credit and v_bal_debit = v_line_debit and v_bal_credit = v_line_credit;

  -- The hash chain is whole
  v_chain_ok := public.verify_chain(v_period.company_id) is null;

  return jsonb_build_object(
    'period_id', v_period.id,
    'year', v_period.year,
    'month', v_period.month,
    'status', v_period.status,
    'earlier_open', v_earlier_open,
    'open_drafts', v_open_drafts,
    'draft_invoices', v_draft_invoices,
    'debit', v_bal_debit::numeric(18,2)::text,
    'credit', v_bal_credit::numeric(18,2)::text,
    'trial_balance_ok', v_balanced,
    'chain_ok', v_chain_ok,
    'ready', v_period.status = 'open' and v_earlier_open = 0 and v_open_drafts = 0
             and v_draft_invoices = 0 and v_balanced and v_chain_ok);
end;
$$;

-- ---------------------------------------------------------------------------
-- seal_period: admin or accountant, with a reason. Refuses a sealed month (KX004), a month with an
-- earlier open month (KX008) and a month whose checklist isn't ready (KX009). Stores who, when, why,
-- the checkpoint hash (the chain head) and the month hash, and writes the audit log.
-- ---------------------------------------------------------------------------
create function public.seal_period(p_period_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period     record;
  v_check      jsonb;
  v_checkpoint text;
  v_month_hash text;
  v_user       uuid := public.current_user_id();
  v_now        timestamptz := now();
begin
  select p.company_id into v_period from public.periods p where p.id = p_period_id;
  if v_period.company_id is null
     or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'KX016';
  end if;

  -- The chain head first, then the month, in the order post_entry takes them, so no posting of the
  -- company runs while the hashes are made. FOR NO KEY UPDATE lets the posting's foreign key wait.
  insert into public.chain_heads (company_id) values (v_period.company_id) on conflict (company_id) do nothing;
  select h.last_hash into v_checkpoint from public.chain_heads h
  where h.company_id = v_period.company_id for update;
  select p.* into v_period from public.periods p where p.id = p_period_id for no key update;

  if v_period.status <> 'open' then
    raise exception 'KX004';
  end if;
  v_check := public.period_checklist(p_period_id);
  if (v_check ->> 'earlier_open')::int > 0 then
    raise exception 'KX008';
  end if;
  if not (v_check ->> 'ready')::boolean then
    raise exception 'KX009';
  end if;

  select public.ledger_hash(coalesce(string_agg(e.hash, chr(10) order by e.seq), '')) into v_month_hash
  from public.journal_entries e
  where e.company_id = v_period.company_id and e.period_id = v_period.id;

  update public.periods
  set status = 'sealed', sealed_by = v_user, sealed_at = v_now, seal_reason = btrim(p_reason),
      checkpoint_hash = v_checkpoint, month_hash = v_month_hash
  where id = v_period.id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_period.company_id, v_user, 'user', 'seal', 'periods', v_period.id,
    jsonb_build_object('year', v_period.year, 'month', v_period.month, 'reason', btrim(p_reason),
                       'checkpoint_hash', v_checkpoint, 'month_hash', v_month_hash));

  return jsonb_build_object(
    'period_id', v_period.id, 'year', v_period.year, 'month', v_period.month, 'status', 'sealed',
    'sealed_by', v_user, 'sealed_at', v_now, 'seal_reason', btrim(p_reason),
    'checkpoint_hash', v_checkpoint, 'month_hash', v_month_hash);
end;
$$;

-- ---------------------------------------------------------------------------
-- Owners and rights
-- ---------------------------------------------------------------------------
alter function public.reject_entry_in_sealed_period() owner to ledger_owner;
alter function public.period_checklist(uuid) owner to ledger_owner;
alter function public.seal_period(uuid, text) owner to ledger_owner;

-- A trigger fires without the EXECUTE right, so nobody needs it.
revoke all on function public.reject_entry_in_sealed_period() from public, anon, authenticated, service_role;
revoke all on function public.period_checklist(uuid) from public, anon, service_role;
revoke all on function public.seal_period(uuid, text) from public, anon, service_role;
grant execute on function public.period_checklist(uuid) to authenticated;
grant execute on function public.seal_period(uuid, text) to authenticated;
