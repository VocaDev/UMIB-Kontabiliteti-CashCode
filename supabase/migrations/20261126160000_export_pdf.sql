-- Kontix #125, part 3: PDFs of the reports of a month and of a posted invoice, made in the background.
-- A member asks with request_export_pdf, which queues an export_pdf job. The worker (kontix_worker)
-- takes it, reads what to print through export_pdf_data (it has no rights on the books themselves),
-- uploads the PDF to the private bucket "exports" at {company_id}/{job_id}, and marks the job done.
-- Members read their companies' PDFs through a signed link the app makes.

-- ---------------------------------------------------------------------------
-- The job type and what to export
-- ---------------------------------------------------------------------------
alter table public.jobs drop constraint jobs_type_check;
alter table public.jobs add constraint jobs_type_check check (type in ('read_document', 'export_pdf'));
-- reports: target_id is the period (the month); invoice: target_id is the invoice.
alter table public.jobs add column export_kind text check (export_kind in ('reports', 'invoice'));
alter table public.jobs add constraint jobs_export_kind_set check ((type = 'export_pdf') = (export_kind is not null));

-- ---------------------------------------------------------------------------
-- Storage: a private bucket of PDFs, at most 10 MB. Only the worker writes it (with its Storage key);
-- members of the company read its files. Nobody changes or deletes a stored file.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exports', 'exports', false, 10485760, array['application/pdf']);

create policy "kontix: members read company exports" on storage.objects
  for select to authenticated
  using (bucket_id = 'exports'
         and public.company_role(public.document_object_company(name)) is not null);

-- ---------------------------------------------------------------------------
-- request_export_pdf: any member of the company (the owner too: they read the reports). Returns the
-- job id. The same export already waiting or running is returned instead of a second job.
-- Errors: KX006 not a member, or the month or the posted invoice isn't the company's;
-- 22023 an unknown kind.
-- ---------------------------------------------------------------------------
create function public.request_export_pdf(p_company_id uuid, p_kind text, p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_job  uuid;
begin
  if v_user is null or public.company_role(p_company_id) is null then
    raise exception 'KX006';
  end if;
  if p_kind is null or p_kind not in ('reports', 'invoice') then
    raise exception 'unknown export kind' using errcode = 'invalid_parameter_value';
  end if;
  if not (p_kind = 'reports' and exists (select 1 from public.periods p
                                         where p.id = p_target_id and p.company_id = p_company_id))
     and not (p_kind = 'invoice' and exists (select 1 from public.invoices i
                                             where i.id = p_target_id and i.company_id = p_company_id
                                               and i.status = 'posted')) then
    raise exception 'KX006';
  end if;

  select j.id into v_job from public.jobs j
  where j.company_id = p_company_id and j.type = 'export_pdf' and j.export_kind = p_kind
    and j.target_id = p_target_id and j.status in ('queued', 'running')
  order by j.created_at limit 1;
  if found then
    return v_job;
  end if;

  insert into public.jobs (company_id, type, export_kind, target_id, created_by)
  values (p_company_id, 'export_pdf', p_kind, p_target_id, v_user)
  returning id into v_job;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (p_company_id, v_user, 'user', 'export_pdf', 'jobs', v_job, jsonb_build_object('kind', p_kind));
  return v_job;
end;
$$;
revoke all on function public.request_export_pdf(uuid, text, uuid) from public, anon, service_role;
grant execute on function public.request_export_pdf(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- export_pdf_data: what the worker prints, for one running export_pdf job and nothing else.
-- reports: the company, the month, and every account with a balance or a movement, from the
-- precomputed account_balances, as the Raportet screen reads them (opening = all earlier months).
-- invoice: the company, the posted invoice, its partner and lines. Amounts are text, never floats.
-- Errors: KX006 the job isn't a running export_pdf job, or its target is gone.
-- ---------------------------------------------------------------------------
create function public.export_pdf_data(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job     public.jobs;
  v_period  public.periods;
  v_company jsonb;
  v_data    jsonb;
begin
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.type = 'export_pdf' and j.status = 'running';
  if not found then
    raise exception 'KX006';
  end if;
  select jsonb_build_object('name', c.name, 'nui', c.nui, 'vat_number', c.vat_number) into v_company
  from public.companies c where c.id = v_job.company_id;

  if v_job.export_kind = 'reports' then
    select * into v_period from public.periods p where p.id = v_job.target_id and p.company_id = v_job.company_id;
    if not found then
      raise exception 'KX006';
    end if;
    select jsonb_build_object('kind', 'reports', 'company', v_company, 'year', v_period.year, 'month', v_period.month,
             'accounts', coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name_sq, 'type', a.type,
               'opening', x.opening::text, 'debit', x.debit::text, 'credit', x.credit::text) order by a.code), '[]'::jsonb))
      into v_data
    from public.accounts a
    cross join lateral (
      select coalesce(sum(b.debit - b.credit) filter (where p.id <> v_period.id), 0) as opening,
             coalesce(sum(b.debit) filter (where p.id = v_period.id), 0) as debit,
             coalesce(sum(b.credit) filter (where p.id = v_period.id), 0) as credit
      from public.account_balances b
      join public.periods p on p.id = b.period_id and p.company_id = b.company_id
      where b.account_id = a.id and b.company_id = a.company_id
        and (p.year < v_period.year or (p.year = v_period.year and p.month <= v_period.month))) x
    where a.company_id = v_job.company_id and (x.opening <> 0 or x.debit <> 0 or x.credit <> 0);
    return v_data;
  end if;

  select jsonb_build_object('kind', 'invoice', 'company', v_company,
           'invoice', jsonb_build_object('kind', i.kind, 'number', i.number, 'issue_date', i.issue_date,
             'due_date', i.due_date, 'net_total', i.net_total::text, 'vat_total', i.vat_total::text,
             'gross_total', i.gross_total::text),
           'partner', jsonb_build_object('name', p.name, 'nui', p.nui, 'vat_number', p.vat_number, 'address', p.address),
           'lines', coalesce((select jsonb_agg(jsonb_build_object('description', l.description,
               'quantity', l.quantity::text, 'unit_price', l.unit_price::text, 'vat_rate', r.rate::text,
               'net', l.net::text, 'vat', l.vat::text) order by l.line_no)
             from public.invoice_lines l left join public.vat_rates r on r.id = l.vat_rate_id
             where l.invoice_id = i.id and l.company_id = i.company_id), '[]'::jsonb))
    into v_data
  from public.invoices i
  join public.partners p on p.id = i.partner_id and p.company_id = i.company_id
  where i.id = v_job.target_id and i.company_id = v_job.company_id and i.status = 'posted';
  if v_data is null then
    raise exception 'KX006';
  end if;
  return v_data;
end;
$$;
revoke all on function public.export_pdf_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.export_pdf_data(uuid) to kontix_worker;
