-- Kontix #52, migration 4: the audit log. Rows are only ever added.

create table public.audit_log (
  id         bigint generated always as identity primary key,
  company_id uuid references public.companies (id),  -- null for platform events, such as a sign-in
  user_id    uuid,  -- no foreign key on purpose: the log outlives a deleted user
  actor      text not null default 'user' check (actor in ('user', 'ai', 'system')),
  action     text not null check (btrim(action) <> ''),  -- post, approve, reverse, seal, reopen, reconcile, invite, login
  entity     text,
  entity_id  uuid,
  data       jsonb not null default '{}'::jsonb,
  at         timestamptz not null default now(),
  check (actor <> 'user' or user_id is not null)
);

create index audit_log_company_at_idx on public.audit_log (company_id, at desc);

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function public.reject_change();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.reject_change();

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;

-- Members read the log of their companies. The platform admin reads only platform events
-- (no company), never a company's log.
grant select on public.audit_log to authenticated;
create policy "read own companies, or platform events as platform admin" on public.audit_log
  for select to authenticated
  using (
    (company_id is not null and public.company_role(company_id) is not null)
    or (company_id is null and public.is_platform_admin())
  );

-- The ledger functions write the log. Users never write it directly.
grant select, insert on public.audit_log to ledger_owner;
create policy "ledger functions" on public.audit_log
  for all to ledger_owner using (true) with check (true);

-- The AI logs what it did, as the AI.
grant insert on public.audit_log to kontix_worker;
create policy "worker logs as ai" on public.audit_log
  for insert to kontix_worker with check (actor = 'ai');
