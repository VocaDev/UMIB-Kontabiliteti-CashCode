-- Kontix #231, second part: the limits that had to wait for #227, #228 and #298, and no reversal of a reversal.
--
-- 1. Limits per user per hour on invitations, document requests and sent month reports. These write their
--    own row and queue no limited job, so each table gets a trigger that counts the user's rows of the
--    last hour. The error is KX023, like the first part (20261216100000_rate_limits.sql).
-- 2. reverse_entry refuses an entry that is itself a reversal (KX029, new). Reversing it would bring the
--    original back while every "was it reversed?" check still says yes, so depreciation or a payment
--    could be posted twice. To bring an amount back, the accountant posts a new entry.
-- 3. The advisor's warnings on the policies of profiles.

-- ---------------------------------------------------------------------------
-- The numbers stay in one place: the same function, with three more actions.
-- Invitations get 30, more than the 20 a company may have open, so KX019 keeps its own message.
-- ---------------------------------------------------------------------------
create or replace function public.rate_limit(p_action text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_action
    when 'upload'           then 100
    when 'export_pdf'       then 60
    when 'export_backup'    then 5
    when 'import'           then 20
    when 'invite'           then 30
    when 'request_document' then 60
    when 'send_report'      then 30
  end;
$$;

-- ---------------------------------------------------------------------------
-- The trigger, for a table that keeps who and when. Its arguments: the action, the user's column and the
-- time's column. It counts across every company of the user, and takes the same lock as jobs_rate_limit,
-- so two calls of one user can't both slip under the limit. A row written with no signed-in user (a seed,
-- a migration) is not limited.
-- ---------------------------------------------------------------------------
create function public.rows_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_used int;
begin
  if v_user is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('kontix_rate_limit:' || v_user::text || ':' || tg_argv[0], 0));

  execute format('select count(*) from %I.%I where %I = $1 and %I > now() - interval ''1 hour''',
                 tg_table_schema, tg_table_name, tg_argv[1], tg_argv[2])
  into v_used using v_user;

  if v_used >= public.rate_limit(tg_argv[0]) then
    raise exception 'KX023';
  end if;
  return new;
end;
$$;
revoke all on function public.rows_rate_limit() from public, anon, authenticated, service_role;

create trigger invitations_rate_limit before insert on public.invitations
  for each row execute function public.rows_rate_limit('invite', 'invited_by', 'created_at');
create trigger document_requests_rate_limit before insert on public.document_requests
  for each row execute function public.rows_rate_limit('request_document', 'asked_by', 'created_at');
create trigger client_month_reports_rate_limit before insert on public.client_month_reports
  for each row execute function public.rows_rate_limit('send_report', 'sent_by', 'sent_at');

create index invitations_invited_by_idx on public.invitations (invited_by, created_at);
create index document_requests_asked_by_idx on public.document_requests (asked_by, created_at);
create index client_month_reports_sent_by_idx on public.client_month_reports (sent_by, sent_at);

-- ---------------------------------------------------------------------------
-- reverse_entry: the same as in 20261114140000_ledger_core.sql, plus the KX029 check. correct_entry goes
-- through it, so a reversal can't be corrected either. The owner (ledger_owner) and the rights stay.
-- ---------------------------------------------------------------------------
create or replace function public.reverse_entry(p_entry_id uuid, p_entry_date date, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry record;
  v_lines jsonb;
begin
  select e.company_id, e.entry_no, e.document_id, e.reversal_of into v_entry
  from public.journal_entries e
  where e.id = p_entry_id;
  -- An unknown entry and an entry of another company look the same to the caller
  if v_entry.company_id is null
     or coalesce(public.company_role(v_entry.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_entry.reversal_of is not null then
    raise exception 'KX029';
  end if;

  select jsonb_agg(jsonb_build_object(
      'account_id', l.account_id, 'partner_id', l.partner_id,
      'debit', l.credit::text, 'credit', l.debit::text, 'description', l.description,
      'vat_code_id', l.vat_code_id, 'vat_role', l.vat_role) order by l.line_no)
  into v_lines
  from public.journal_lines l
  where l.entry_id = p_entry_id;

  return public.ledger_post_entry(
    v_entry.company_id, p_entry_date,
    'Stornim i ' || v_entry.entry_no || coalesce(': ' || nullif(btrim(p_reason), ''), ''),
    v_lines, 'reversal', null, p_entry_id, v_entry.document_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- The three warnings of the Supabase advisor (auth_rls_initplan): the policies on profiles called
-- auth.uid() once per row. Inside a subselect it runs once per query. The rules themselves don't change.
-- ---------------------------------------------------------------------------
alter policy "read own profile, people in the same companies, or as platform admin" on public.profiles
  using (
    id = (select auth.uid())
    or (select public.is_platform_admin())
    or exists (
      select 1 from public.company_members mine
      join public.company_members theirs on theirs.company_id = mine.company_id
      where mine.user_id = (select auth.uid()) and theirs.user_id = profiles.id));
alter policy "create own profile" on public.profiles with check (id = (select auth.uid()));
alter policy "edit own profile" on public.profiles
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
