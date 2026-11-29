-- Kontix #182: VAT filing, step 4 "Paguaj dhe ruaj" (product-spec.md, "VAT filing, in four steps").
-- The user files on ATK's EDI; Kontix stores the month's filing with the EDI confirmation number, once.
-- Steps 1 to 3 (check the books, export them, file on EDI) are on the screen and store nothing.
-- After the filing, the VAT lock (KX013, architecture.md section 8) refuses new lines with a VAT code
-- in that month; lines without VAT can still be posted until the month is sealed.

create table public.vat_returns (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  period_id  uuid not null,
  edi_ref    text not null check (btrim(edi_ref) <> '' and length(edi_ref) <= 100),
  filed_by   uuid,  -- no foreign key, like audit_log: the record outlives a deleted user
  filed_at   timestamptz not null default now(),
  unique (company_id, period_id),
  foreign key (period_id, company_id) references public.periods (id, company_id)
);

-- A filing is final: it is never changed or deleted.
create trigger vat_returns_append_only
  before update or delete on public.vat_returns
  for each row execute function public.reject_change();
create trigger vat_returns_no_truncate
  before truncate on public.vat_returns
  for each statement execute function public.reject_change();

alter table public.vat_returns enable row level security;
revoke all on public.vat_returns from anon, authenticated, service_role;
grant select on public.vat_returns to authenticated;
create policy "read own companies" on public.vat_returns
  for select to authenticated using (public.company_role(company_id) is not null);

-- ---------------------------------------------------------------------------
-- The VAT lock: a journal line with a VAT code in a month whose VAT return is filed is refused.
-- It runs when the line is written, so it holds for every function that posts.
-- ---------------------------------------------------------------------------
create function public.reject_vat_line_in_filed_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.vat_code_id is not null and exists (
       select 1 from public.journal_entries e
       join public.vat_returns r on r.company_id = e.company_id and r.period_id = e.period_id
       where e.id = new.entry_id) then
    raise exception 'KX013';
  end if;
  return new;
end;
$$;
revoke all on function public.reject_vat_line_in_filed_month() from public, anon, authenticated, service_role;

create trigger journal_lines_vat_lock
  before insert on public.journal_lines
  for each row execute function public.reject_vat_line_in_filed_month();

-- ---------------------------------------------------------------------------
-- file_vat_return(period_id, edi_ref) returns the filing's id.
-- Errors: KX006 not admin or accountant of the company (the owner can't file), or an unknown month;
-- KX010 the month is filed already; 22023 the company isn't VAT-registered, no EDI number, or the
-- month isn't over yet (filing it early would lock its VAT for the rest of the month).
-- ---------------------------------------------------------------------------
create function public.file_vat_return(p_period_id uuid, p_edi_ref text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := auth.uid();
  v_period public.periods;
  v_id     uuid;
begin
  select p.* into v_period from public.periods p where p.id = p_period_id;
  if v_user is null or v_period.id is null
     or coalesce(public.company_role(v_period.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if not (select c.vat_registered from public.companies c where c.id = v_period.company_id) then
    raise exception 'the company is not VAT-registered' using errcode = 'invalid_parameter_value';
  end if;
  if p_edi_ref is null or btrim(p_edi_ref) = '' or length(btrim(p_edi_ref)) > 100 then
    raise exception 'an EDI confirmation number is required' using errcode = 'invalid_parameter_value';
  end if;
  if make_date(v_period.year, v_period.month, 1) + interval '1 month' > current_date then
    raise exception 'the month is not over yet' using errcode = 'invalid_parameter_value';
  end if;
  -- The chain head, as ledger_post_entry takes it: a posting and a filing of one company take turns,
  -- so no VAT line slips into the month while it is filed.
  insert into public.chain_heads (company_id) values (v_period.company_id) on conflict (company_id) do nothing;
  perform 1 from public.chain_heads h where h.company_id = v_period.company_id for update;
  if exists (select 1 from public.vat_returns r where r.company_id = v_period.company_id and r.period_id = v_period.id) then
    raise exception 'KX010';
  end if;

  insert into public.vat_returns (company_id, period_id, edi_ref, filed_by)
  values (v_period.company_id, v_period.id, btrim(p_edi_ref), v_user)
  returning id into v_id;

  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_period.company_id, v_user, 'user', 'file_vat', 'vat_returns', v_id,
    jsonb_build_object('year', v_period.year, 'month', v_period.month, 'edi_ref', btrim(p_edi_ref)));
  return v_id;
end;
$$;
revoke all on function public.file_vat_return(uuid, text) from public, anon, service_role;
grant execute on function public.file_vat_return(uuid, text) to authenticated;
