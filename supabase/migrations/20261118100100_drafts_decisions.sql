-- Kontix #108, part 2: entry drafts and their lines, the append-only AI decision log, and the
-- "never safe" rule as a trigger. A draft is kept after posting (status and entry_id) and frozen.
-- The worker (kontix_worker) inserts AI drafts and decisions; only post_draft (part 3) posts.

-- ---------------------------------------------------------------------------
-- entry_drafts: a proposed journal entry. From a person (manual, opening), the AI or an import.
-- ---------------------------------------------------------------------------
create table public.entry_drafts (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies (id),
  source            text not null check (source in ('manual', 'opening', 'ai', 'import')),
  status            text not null default 'draft' check (status in ('draft', 'posted', 'rejected')),
  entry_date        date not null,
  description       text not null check (btrim(description) <> '' and length(description) <= 500),
  document_id       uuid,
  partner_id        uuid,
  category_id       uuid,
  grp               text check (grp in ('safe', 'decide', 'ask_owner')),  -- set by the AI only
  reason            text,       -- why the AI proposes it (Albanian)
  question          text,       -- own business: the plain question for the owner
  unbalanced_reason text,       -- why the AI left no balanced lines
  ai_fields         jsonb,      -- {"fields": {...}, "confidence": {...}} as the AI read them
  changed           boolean not null default false,  -- a person changed an AI draft ("Ndrysho")
  entry_id          uuid,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  posted_by         uuid references auth.users (id),
  posted_at         timestamptz,
  unique (id, company_id),
  foreign key (document_id, company_id) references public.documents (id, company_id),
  foreign key (partner_id, company_id) references public.partners (id, company_id),
  foreign key (category_id, company_id) references public.categories (id, company_id),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id),
  check ((status = 'posted') = (entry_id is not null)),
  check (grp is null or source = 'ai')
);

create index entry_drafts_company_status_idx on public.entry_drafts (company_id, status, grp);
create index entry_drafts_partner_idx on public.entry_drafts (company_id, partner_id) where status = 'posted';

create table public.entry_draft_lines (
  id          uuid primary key default gen_random_uuid(),
  draft_id    uuid not null,
  company_id  uuid not null,
  line_no     int not null check (line_no > 0),
  account_id  uuid not null,
  partner_id  uuid,
  debit       numeric(18,2) not null default 0 check (debit >= 0),
  credit      numeric(18,2) not null default 0 check (credit >= 0),
  description text,
  vat_code_id uuid references public.vat_codes (id),
  vat_role    text check (vat_role in ('base', 'tax')),
  confidence  numeric(4,3) check (confidence between 0 and 1),
  unique (draft_id, line_no),
  foreign key (draft_id, company_id) references public.entry_drafts (id, company_id) on delete cascade,
  foreign key (account_id, company_id) references public.accounts (id, company_id),
  foreign key (partner_id, company_id) references public.partners (id, company_id),
  check ((vat_code_id is null) = (vat_role is null))
);

-- ---------------------------------------------------------------------------
-- ai_decisions: what the AI proposed, and later who approved it. Append-only: an approval is a
-- new row with approved_by and approved_at, never an edit of the AI's row.
-- ---------------------------------------------------------------------------
create table public.ai_decisions (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null,
  draft_id      uuid not null,
  model_version text not null default '',
  fields        jsonb not null default '{}'::jsonb,
  confidence    jsonb not null default '{}'::jsonb,
  grp           text check (grp in ('safe', 'decide', 'ask_owner')),
  reason        text,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  foreign key (draft_id, company_id) references public.entry_drafts (id, company_id),
  check ((approved_by is null) = (approved_at is null))
);

create index ai_decisions_draft_idx on public.ai_decisions (draft_id);

create trigger ai_decisions_append_only
  before update or delete on public.ai_decisions
  for each row execute function public.reject_change();
create trigger ai_decisions_no_truncate
  before truncate on public.ai_decisions
  for each statement execute function public.reject_change();

-- ---------------------------------------------------------------------------
-- A posted or rejected draft is frozen, with its lines (KX010). updated_at moves on every change.
-- ---------------------------------------------------------------------------
create function public.draft_frozen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_table_name = 'entry_drafts' then
    v_status := old.status;
  else
    select d.status into v_status
    from public.entry_drafts d
    where d.id = case when tg_op = 'INSERT' then new.draft_id else old.draft_id end;
  end if;
  if v_status is distinct from 'draft' and not (tg_table_name = 'entry_draft_lines' and v_status is null) then
    raise exception 'KX010' using detail = 'A posted or rejected draft never changes.';
  end if;
  if tg_table_name = 'entry_drafts' and tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger entry_drafts_frozen
  before update or delete on public.entry_drafts
  for each row execute function public.draft_frozen();
create trigger entry_draft_lines_frozen
  before insert or update or delete on public.entry_draft_lines
  for each row execute function public.draft_frozen();

-- ---------------------------------------------------------------------------
-- "Never safe" (architecture.md section 10). The AI's group "safe" becomes "decide" when:
-- the supplier is unknown or has fewer than 3 posted invoices or drafts; the currency isn't EUR;
-- a line has a reverse-charge or import VAT code; it is a credit note (a negative total or VAT
-- amount); the date is in an earlier month; or the total is above companies.safe_limit (or can't
-- be read). The lines arrive after the draft, so their trigger checks again. A bug or a prompt
-- injection in the worker can't make anything safe.
-- ---------------------------------------------------------------------------
create function public.draft_never_safe(p_draft public.entry_drafts)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fields jsonb := coalesce(p_draft.ai_fields -> 'fields', '{}'::jsonb);
  v_total  text := v_fields ->> 'total_gross';
  v_limit  numeric;
  v_seen   int;
begin
  select c.safe_limit into v_limit from public.companies c where c.id = p_draft.company_id;

  -- The first 3 invoices of a supplier
  if p_draft.partner_id is null then
    return true;
  end if;
  select (select count(*) from public.entry_drafts d
          where d.company_id = p_draft.company_id and d.partner_id = p_draft.partner_id
            and d.status = 'posted' and d.id <> p_draft.id)
       + (select count(*) from public.invoices i
          where i.company_id = p_draft.company_id and i.partner_id = p_draft.partner_id
            and i.kind = 'purchase' and i.status = 'posted')
  into v_seen;
  if v_seen < 3 then
    return true;
  end if;

  -- Foreign or unknown currency
  if upper(coalesce(v_fields ->> 'currency', '')) <> 'EUR' then
    return true;
  end if;

  -- An earlier month
  if p_draft.entry_date < date_trunc('month', current_date)::date then
    return true;
  end if;

  -- A credit note: a negative total, or a negative amount in the VAT summary
  if coalesce(v_fields ->> 'document_kind', '') = 'credit_note'
     or coalesce(v_total, '') like '-%'
     or exists (select 1 from jsonb_array_elements(
                  case when jsonb_typeof(v_fields -> 'totals_by_rate') = 'array'
                       then v_fields -> 'totals_by_rate' else '[]'::jsonb end) as t
                where coalesce(t ->> 'net', '') like '-%' or coalesce(t ->> 'vat', '') like '-%') then
    return true;
  end if;

  -- Above the company's limit, read from the document and from the lines
  if v_total is null or v_total !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' or v_total::numeric > v_limit then
    return true;
  end if;
  if (select coalesce(sum(l.debit), 0) from public.entry_draft_lines l where l.draft_id = p_draft.id) > v_limit then
    return true;
  end if;

  -- Reverse charge or import VAT on a line
  if exists (select 1 from public.entry_draft_lines l join public.vat_codes v on v.id = l.vat_code_id
             where l.draft_id = p_draft.id and v.kind in ('reverse_charge', 'import')) then
    return true;
  end if;

  return false;
end;
$$;

create function public.draft_check_safe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.grp = 'safe' and public.draft_never_safe(new) then
    new.grp := 'decide';
  end if;
  return new;
end;
$$;

create function public.draft_line_check_safe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft public.entry_drafts;
begin
  select * into v_draft from public.entry_drafts d where d.id = new.draft_id;
  if v_draft.grp = 'safe' and public.draft_never_safe(v_draft) then
    update public.entry_drafts set grp = 'decide' where id = new.draft_id;
  end if;
  return null;
end;
$$;

-- A decision never says "safe" for a draft that isn't: the log keeps the group that stands.
create function public.decision_check_safe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_grp text;
begin
  select d.grp into v_grp from public.entry_drafts d where d.id = new.draft_id;
  if new.grp = 'safe' and v_grp is distinct from 'safe' then
    new.grp := v_grp;
  end if;
  return new;
end;
$$;

-- Not on a status change: posting keeps the group the draft had.
create trigger entry_drafts_never_safe
  before insert or update of grp, company_id, partner_id, entry_date, ai_fields on public.entry_drafts
  for each row execute function public.draft_check_safe();
create trigger entry_draft_lines_never_safe
  after insert or update on public.entry_draft_lines
  for each row execute function public.draft_line_check_safe();
create trigger ai_decisions_never_safe
  before insert on public.ai_decisions
  for each row execute function public.decision_check_safe();

revoke all on function public.draft_frozen() from public, anon, authenticated, service_role;
revoke all on function public.draft_never_safe(public.entry_drafts) from public, anon, authenticated, service_role;
revoke all on function public.draft_check_safe() from public, anon, authenticated, service_role;
revoke all on function public.draft_line_check_safe() from public, anon, authenticated, service_role;
revoke all on function public.decision_check_safe() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rights and Row Level Security
-- ---------------------------------------------------------------------------
alter table public.entry_drafts enable row level security;
alter table public.entry_draft_lines enable row level security;
alter table public.ai_decisions enable row level security;

revoke all on public.entry_drafts, public.entry_draft_lines, public.ai_decisions
  from anon, authenticated, service_role;

-- Members read. People write drafts only through save_draft, post_draft, reject_draft and
-- approve_drafts (part 3), which check the role.
grant select on public.entry_drafts, public.entry_draft_lines, public.ai_decisions to authenticated;
create policy "read own companies" on public.entry_drafts
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.entry_draft_lines
  for select to authenticated using (public.company_role(company_id) is not null);
create policy "read own companies" on public.ai_decisions
  for select to authenticated using (public.company_role(company_id) is not null);

-- kontix_worker: inserts AI drafts, their lines and the decisions. It reads drafts for the
-- duplicate check. It never updates or deletes a draft, and never posts.
grant select on public.entry_drafts, public.entry_draft_lines to kontix_worker;
grant insert (company_id, source, status, entry_date, description, document_id, partner_id, category_id,
              grp, reason, question, unbalanced_reason, ai_fields)
  on public.entry_drafts to kontix_worker;
grant insert (draft_id, company_id, line_no, account_id, partner_id, debit, credit, description,
              vat_code_id, vat_role, confidence)
  on public.entry_draft_lines to kontix_worker;
grant insert (company_id, draft_id, model_version, fields, confidence, grp, reason)
  on public.ai_decisions to kontix_worker;

create policy "worker reads drafts" on public.entry_drafts
  for select to kontix_worker using (true);
create policy "worker adds ai drafts" on public.entry_drafts
  for insert to kontix_worker
  with check (source = 'ai' and status = 'draft' and entry_id is null and created_by is null);
create policy "worker reads draft lines" on public.entry_draft_lines
  for select to kontix_worker using (true);
create policy "worker adds lines to ai drafts" on public.entry_draft_lines
  for insert to kontix_worker
  with check (exists (select 1 from public.entry_drafts d
                      where d.id = draft_id and d.company_id = entry_draft_lines.company_id
                        and d.source = 'ai' and d.status = 'draft'));
create policy "worker logs ai decisions" on public.ai_decisions
  for insert to kontix_worker
  with check (approved_by is null and exists (
    select 1 from public.entry_drafts d
    where d.id = draft_id and d.company_id = ai_decisions.company_id and d.source = 'ai'));
