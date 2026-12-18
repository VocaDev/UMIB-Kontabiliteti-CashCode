-- Kontix #353: the two VAT books of a month as PDF, through the export_pdf job of #125.
-- jobs.export_kind and request_export_pdf allow only 'reports' and 'invoice', and export_pdf_data reads
-- only those two, so two more kinds need this migration: 'vat_sales' and 'vat_purchases'. Their target_id
-- is the period, as for 'reports'. export_pdf_data stays as it is; the worker reads a book through
-- vat_book_pdf_data.

-- ---------------------------------------------------------------------------
-- The two kinds
-- ---------------------------------------------------------------------------
alter table public.jobs drop constraint jobs_export_kind_check;
alter table public.jobs add constraint jobs_export_kind_check
  check (export_kind in ('reports', 'invoice', 'vat_sales', 'vat_purchases'));

-- ---------------------------------------------------------------------------
-- request_export_pdf: the function of #125, with the two kinds added. The books are for a VAT-registered
-- company only, as the CSV and Excel downloads. create or replace keeps its owner and its rights.
-- Errors: KX006 not a member, the month or the posted invoice isn't the company's, or a VAT book of a
-- company that isn't VAT-registered; 22023 an unknown kind; KX023 over the hourly limit (trigger on jobs).
-- ---------------------------------------------------------------------------
create or replace function public.request_export_pdf(p_company_id uuid, p_kind text, p_target_id uuid)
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
  if p_kind is null or p_kind not in ('reports', 'invoice', 'vat_sales', 'vat_purchases') then
    raise exception 'unknown export kind' using errcode = 'invalid_parameter_value';
  end if;
  if not (p_kind = 'reports' and exists (select 1 from public.periods p
                                         where p.id = p_target_id and p.company_id = p_company_id))
     and not (p_kind = 'invoice' and exists (select 1 from public.invoices i
                                             where i.id = p_target_id and i.company_id = p_company_id
                                               and i.status = 'posted'))
     and not (p_kind in ('vat_sales', 'vat_purchases')
              and exists (select 1 from public.periods p join public.companies c on c.id = p.company_id
                          where p.id = p_target_id and p.company_id = p_company_id and c.vat_registered)) then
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

-- ---------------------------------------------------------------------------
-- vat_book_pdf_data: what the worker prints, for one running job of these two kinds and nothing else:
-- the company, the month and the rows of vat_sales_book or vat_purchase_book, the same views, month and
-- order as the CSV and Excel files. Every value is text (jsonb_each_text), so an amount is never a float.
-- The views are security_invoker, so here they read as this function's owner: the company of the job is
-- the filter.
-- Errors: KX006 the job isn't a running job of these kinds, or its month is gone.
-- ---------------------------------------------------------------------------
create function public.vat_book_pdf_data(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job    public.jobs;
  v_period public.periods;
  v_from   date;
  v_to     date;
  v_rows   jsonb;
begin
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.type = 'export_pdf' and j.status = 'running'
    and j.export_kind in ('vat_sales', 'vat_purchases');
  if not found then
    raise exception 'KX006';
  end if;
  select * into v_period from public.periods p where p.id = v_job.target_id and p.company_id = v_job.company_id;
  if not found then
    raise exception 'KX006';
  end if;
  v_from := make_date(v_period.year, v_period.month, 1);
  v_to := (v_from + interval '1 month')::date - 1;

  if v_job.export_kind = 'vat_sales' then
    select jsonb_agg((select jsonb_object_agg(x.key, x.value) from jsonb_each_text(to_jsonb(b)) x)
                     order by b.entry_date, b.document_no, b.entry_id)
      into v_rows
    from public.vat_sales_book b
    where b.company_id = v_job.company_id and b.entry_date between v_from and v_to;
  else
    select jsonb_agg((select jsonb_object_agg(x.key, x.value) from jsonb_each_text(to_jsonb(b)) x)
                     order by b.entry_date, b.document_no, b.entry_id)
      into v_rows
    from public.vat_purchase_book b
    where b.company_id = v_job.company_id and b.entry_date between v_from and v_to;
  end if;

  return (select jsonb_build_object('kind', v_job.export_kind,
            'company', jsonb_build_object('name', c.name, 'nui', c.nui, 'vat_number', c.vat_number),
            'year', v_period.year, 'month', v_period.month, 'rows', coalesce(v_rows, '[]'::jsonb))
          from public.companies c where c.id = v_job.company_id);
end;
$$;
revoke all on function public.vat_book_pdf_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.vat_book_pdf_data(uuid) to kontix_worker;
