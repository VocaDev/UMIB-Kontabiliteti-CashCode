-- Kontix #217, part 2: post_vat_case posts a VAT special case in one transaction, through ledger_post_entry
-- (source 'vat_case'), with the entry vat_case_build makes (the previous migration). vat_cases keeps each case
-- with its document number and partner, which the VAT books show in columns 2 to 4.

alter table public.journal_entries drop constraint journal_entries_source_check;
alter table public.journal_entries add constraint journal_entries_source_check
  check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening',
                    'closing', 'depreciation', 'payroll', 'payment', 'z_report', 'vat_case'));

-- ---------------------------------------------------------------------------
-- vat_cases: append-only, like the journal. The id is the caller's request id and the entry's source_id.
-- The document number and the partner are what the VAT books show in columns 2 to 4.
-- ---------------------------------------------------------------------------
create table public.vat_cases (
  id           uuid primary key,
  company_id   uuid not null references public.companies (id),
  entry_id     uuid not null,
  kind         text not null check (kind in ('reverse_charge', 'import', 'exempt')),
  vat_code_id  uuid not null references public.vat_codes (id),
  document_no  text not null check (btrim(document_no) <> '' and length(document_no) <= 100),
  partner_name text not null check (btrim(partner_name) <> '' and length(partner_name) <= 200),
  partner_nui  text check (partner_nui ~ '^[0-9]{9}$'),
  reason       text check (btrim(reason) <> '' and length(reason) <= 300),
  base         numeric(18,2) not null check (base > 0),
  vat          numeric(18,2) not null check (vat >= 0),
  posted_by    uuid,  -- no foreign key, like audit_log
  created_at   timestamptz not null default now(),
  check (kind <> 'exempt' or (reason is not null and vat = 0)),
  check (kind = 'exempt' or (partner_nui is null and vat > 0)),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id)
);

create trigger vat_cases_append_only
  before update or delete on public.vat_cases
  for each row execute function public.reject_change();
create trigger vat_cases_no_truncate
  before truncate on public.vat_cases
  for each statement execute function public.reject_change();

alter table public.vat_cases enable row level security;
revoke all on public.vat_cases from anon, authenticated, service_role;
grant select on public.vat_cases to authenticated;
create policy "read own companies" on public.vat_cases
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.vat_cases to ledger_owner;
create policy "ledger functions" on public.vat_cases
  for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- post_vat_case: posts the case in one transaction. p_request_id is the screen's id for this case, so a
-- double click or a retry posts nothing twice (KX010). Returns the journal entry id.
-- ---------------------------------------------------------------------------
create function public.post_vat_case(p_company_id uuid, p_vat_code text, p_entry_date date, p_document_no text,
                                     p_partner_name text, p_partner_nui text, p_reason text, p_amount text,
                                     p_account_id uuid, p_counter_account_id uuid, p_vat_paid_from_id uuid,
                                     p_request_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_case  jsonb;
  v_entry uuid;
begin
  v_case := public.vat_case_build(p_company_id, p_vat_code, p_entry_date, p_document_no, p_partner_name,
                                  p_partner_nui, p_reason, p_amount, p_account_id, p_counter_account_id,
                                  p_vat_paid_from_id);
  if p_request_id is null then
    raise exception 'KX021';
  end if;
  v_entry := public.ledger_post_entry(p_company_id, p_entry_date, v_case ->> 'description', v_case -> 'lines',
                                      'vat_case', p_request_id);

  -- The id is the last word: a request id already used by another company raises here, and undoes the entry.
  insert into public.vat_cases (id, company_id, entry_id, kind, vat_code_id, document_no, partner_name, partner_nui,
                                reason, base, vat, posted_by)
  values (p_request_id, p_company_id, v_entry, v_case ->> 'kind', (v_case ->> 'vat_code_id')::uuid,
          v_case ->> 'document_no', v_case ->> 'partner_name', v_case ->> 'partner_nui', v_case ->> 'reason',
          (v_case ->> 'base')::numeric, (v_case ->> 'vat')::numeric, public.current_user_id())
  on conflict (id) do nothing;
  if not found then
    raise exception 'KX010';
  end if;
  return v_entry;
end;
$$;

alter function public.post_vat_case(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid, uuid) owner to ledger_owner;
revoke all on function public.post_vat_case(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid, uuid)
  from public, anon, service_role;
grant execute on function public.post_vat_case(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- The VAT books: a case's entry shows its own document number, partner and buyer's NUI. With no NUI the
-- export puts ATK's code in column 4: 6 for the reverse charge in the sales book, 8 for an import.
-- ---------------------------------------------------------------------------
create or replace view public.vat_book_documents with (security_invoker = true) as
select e.id as entry_id, coalesce(i.number, vc.document_no, e.entry_no) as document_no,
       coalesce(p.name, vc.partner_name) as partner_name,
       case when e.source = 'z_report' then '1' else coalesce(p.nui, vc.partner_nui) end as partner_nui,
       p.vat_number as partner_vat_number
from public.journal_entries e
left join public.invoices i on e.source = 'invoice' and i.id = e.source_id and i.company_id = e.company_id
left join public.vat_cases vc on e.source = 'vat_case' and vc.entry_id = e.id and vc.company_id = e.company_id
left join lateral (
  select l.partner_id from public.journal_lines l
  where l.entry_id = e.id and l.partner_id is not null order by l.line_no limit 1) lp on true
left join public.partners p on p.id = lp.partner_id;
