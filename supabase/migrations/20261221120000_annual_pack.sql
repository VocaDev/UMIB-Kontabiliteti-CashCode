-- Kontix #238: the annual pack, one PDF with the five statements of a year (Law 06/L-032, art. 14), through
-- the export_pdf job of #125.
--
--   * jobs.export_kind takes a fifth kind, 'annual_pack'. Its target_id is the year's December
--     (periods.id), so the job still points at a row of the company.
--   * jobs.is_final: the pack of a closed year. There is one per company and year: a second request gives
--     back the same job, so it downloads as the same file (art. 14.8: the pack is kept and never changed).
--     A unique index keeps that true for two requests at the same moment. Before the close a pack is a
--     draft and is made anew on every request, as its figures still move.
--   * annual_pack_pdf_data gives the worker what it prints. The figures are those of year_balance_sheet and
--     the other four functions of #229, called as they are, so the PDF can't differ from the screen.
--     Those functions ask for the caller's membership, and the worker has none. They run here as
--     ledger_owner, a role with no login that only our own functions can be, and year_statement_check
--     accepts it: request_export_pdf checked the person who asked.

-- ---------------------------------------------------------------------------
-- The kind, and the pack that is made once
-- ---------------------------------------------------------------------------
alter table public.jobs drop constraint jobs_export_kind_check;
alter table public.jobs add constraint jobs_export_kind_check
  check (export_kind in ('reports', 'invoice', 'vat_sales', 'vat_purchases', 'annual_pack'));
alter table public.jobs add column is_final boolean not null default false;
alter table public.jobs add constraint jobs_final_is_annual_pack check (not is_final or export_kind = 'annual_pack');
create unique index jobs_annual_pack_once on public.jobs (company_id, target_id) where is_final and status <> 'failed';

-- ---------------------------------------------------------------------------
-- request_export_pdf: the function of 20261217140000_vat_books_pdf.sql with the kind 'annual_pack' added.
-- create or replace keeps its owner and its rights.
-- Errors: KX006 not a member, or the month, the posted invoice or the December isn't the company's, or a
-- VAT book of a company that isn't VAT-registered; 22023 an unknown kind; KX023 over the hourly limit.
-- ---------------------------------------------------------------------------
create or replace function public.request_export_pdf(p_company_id uuid, p_kind text, p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_job   uuid;
  v_final boolean := false;
begin
  if v_user is null or public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;
  if p_kind is null or p_kind not in ('reports', 'invoice', 'vat_sales', 'vat_purchases', 'annual_pack') then
    raise exception 'unknown export kind' using errcode = 'invalid_parameter_value';
  end if;
  if not (p_kind = 'reports' and exists (select 1 from public.periods p
                                         where p.id = p_target_id and p.company_id = p_company_id))
     and not (p_kind = 'annual_pack' and exists (select 1 from public.periods p
                                                 where p.id = p_target_id and p.company_id = p_company_id and p.month = 12))
     and not (p_kind = 'invoice' and exists (select 1 from public.invoices i
                                             where i.id = p_target_id and i.company_id = p_company_id
                                               and i.status = 'posted'))
     and not (p_kind in ('vat_sales', 'vat_purchases')
              and exists (select 1 from public.periods p join public.companies c on c.id = p.company_id
                          where p.id = p_target_id and p.company_id = p_company_id and c.vat_registered)) then
    raise exception 'KX006';
  end if;

  if p_kind = 'annual_pack' then
    v_final := exists (select 1 from public.fiscal_years f
                       join public.periods p on p.company_id = f.company_id and p.year = f.year
                       where p.id = p_target_id and f.company_id = p_company_id);
  end if;

  -- The one still being made or, for a closed year's pack, also the one that is ready.
  select j.id into v_job from public.jobs j
  where j.company_id = p_company_id and j.type = 'export_pdf' and j.export_kind = p_kind
    and j.target_id = p_target_id and j.is_final = v_final
    and (j.status in ('queued', 'running') or (v_final and j.status = 'done'))
  order by j.created_at limit 1;
  if found then
    return v_job;
  end if;

  insert into public.jobs (company_id, type, export_kind, target_id, created_by, is_final)
  values (p_company_id, 'export_pdf', p_kind, p_target_id, v_user, v_final)
  on conflict (company_id, target_id) where is_final and status <> 'failed' do nothing
  returning id into v_job;
  if v_job is null then  -- another request for the same closed year came first
    select j.id into v_job from public.jobs j
    where j.company_id = p_company_id and j.target_id = p_target_id and j.is_final and j.status <> 'failed';
    return v_job;
  end if;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_company_id, v_user, 'user', 'export_pdf', 'jobs', v_job, jsonb_build_object('kind', p_kind));
  return v_job;
end;
$$;

-- ---------------------------------------------------------------------------
-- year_statement_check: that of 20261214100000_year_end_statements.sql, and now also open to ledger_owner,
-- for annual_pack_figures below. Nobody signs in as ledger_owner, and "authenticated" can't become it.
-- ---------------------------------------------------------------------------
create or replace function public.year_statement_check(p_company_id uuid, p_year int)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_company_id is null or (current_user <> 'ledger_owner' and public.company_role(p_company_id) is null) then
    raise exception 'KX006';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'KX007';
  end if;
end;
$$;
grant execute on function public.year_account_amounts(uuid, int), public.year_account_pairs(uuid, int),
  public.year_statement_check(uuid, int), public.year_balance_sheet(uuid, int), public.year_income_statement(uuid, int),
  public.year_equity_changes(uuid, int), public.year_cash_movements(uuid, int), public.year_cash_flow(uuid, int),
  public.year_notes(uuid, int) to ledger_owner;

-- ---------------------------------------------------------------------------
-- annual_pack_figures: the rows of the five statements, in their order, amounts as text. Internal: it
-- trusts its caller, so only annual_pack_pdf_data may call it.
-- ---------------------------------------------------------------------------
create function public.annual_pack_figures(p_company_id uuid, p_year int)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'balance', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'code', r.code, 'name', r.name_sq,
                  'amount', r.amount::text, 'prior', r.prior_amount::text) order by r.n), '[]'::jsonb)
                from public.year_balance_sheet(p_company_id, p_year) with ordinality
                  r (kind, code, name_sq, name_en, amount, prior_amount, n)),
    'income', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'code', r.code, 'name', r.name_sq,
                 'amount', r.amount::text, 'prior', r.prior_amount::text) order by r.n), '[]'::jsonb)
               from public.year_income_statement(p_company_id, p_year) with ordinality
                 r (kind, code, name_sq, name_en, amount, prior_amount, n)),
    'cash', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'code', r.code, 'name', r.name_sq,
               'amount', r.amount::text, 'prior', r.prior_amount::text) order by r.n), '[]'::jsonb)
             from public.year_cash_flow(p_company_id, p_year) with ordinality
               r (kind, code, name_sq, name_en, amount, prior_amount, n)),
    'equity', (select coalesce(jsonb_agg(jsonb_build_object('kind', r.line, 'amount', r.amount::text,
                 'prior', r.prior_amount::text) order by r.n), '[]'::jsonb)
               from public.year_equity_changes(p_company_id, p_year) with ordinality r (line, amount, prior_amount, n)),
    'notes', (select coalesce(jsonb_agg(jsonb_build_object('section', r.section, 'key', r.key, 'code', r.code,
                'name', r.name_sq, 'opening', r.opening::text, 'movement', r.movement::text, 'closing', r.closing::text,
                'prior', r.prior_closing::text) order by r.n), '[]'::jsonb)
              from public.year_notes(p_company_id, p_year) with ordinality
                r (section, key, code, name_sq, name_en, opening, movement, closing, prior_closing, n)));
$$;
alter function public.annual_pack_figures(uuid, int) owner to ledger_owner;
revoke all on function public.annual_pack_figures(uuid, int) from public, anon, authenticated, service_role;
grant execute on function public.annual_pack_figures(uuid, int) to postgres;

-- ---------------------------------------------------------------------------
-- annual_pack_pdf_data: what the worker prints, for one running annual_pack job and nothing else: the
-- company, the year, the day it was closed (null for a draft) and the five statements.
-- Errors: KX006 the job isn't a running annual_pack job, or its December is gone.
-- ---------------------------------------------------------------------------
create function public.annual_pack_pdf_data(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job  public.jobs;
  v_year int;
begin
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.type = 'export_pdf' and j.status = 'running' and j.export_kind = 'annual_pack';
  if not found then
    raise exception 'KX006';
  end if;
  select p.year into v_year from public.periods p where p.id = v_job.target_id and p.company_id = v_job.company_id;
  if not found then
    raise exception 'KX006';
  end if;
  return (select jsonb_build_object('kind', 'annual_pack',
            'company', jsonb_build_object('name', c.name, 'nui', c.nui, 'vat_number', c.vat_number), 'year', v_year,
            'closed_on', (select (f.closed_at at time zone 'Europe/Belgrade')::date from public.fiscal_years f
                          where f.company_id = c.id and f.year = v_year))
          || public.annual_pack_figures(c.id, v_year)
          from public.companies c where c.id = v_job.company_id);
end;
$$;
revoke all on function public.annual_pack_pdf_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.annual_pack_pdf_data(uuid) to kontix_worker;
