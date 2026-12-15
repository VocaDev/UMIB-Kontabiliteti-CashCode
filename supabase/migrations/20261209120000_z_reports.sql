-- Kontix #216, part 1: the daily Z report (for the Arka ditore screen). One row per company and day, and
-- book_z_report, which books the day in one transaction through ledger_post_entry (source 'z_report'):
-- cash and card in, the sales by VAT rate, and the VAT out. A day can't be booked twice. In the sales book
-- the day's entry carries "1" in the buyer's number column: sales through a fiscal device, the daily
-- turnover (notes/kosovo-rules.md, the UIN/FN rules of the sales book).

alter table public.journal_entries drop constraint journal_entries_source_check;
alter table public.journal_entries add constraint journal_entries_source_check
  check (source in ('manual', 'invoice', 'bank', 'import', 'ai', 'reversal', 'opening',
                    'closing', 'depreciation', 'payroll', 'payment', 'z_report'));

-- ---------------------------------------------------------------------------
-- z_reports: append-only, like the journal. lines holds what was booked per VAT rate (gross, net, VAT).
-- ---------------------------------------------------------------------------
create table public.z_reports (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id),
  report_date date not null,
  cash        numeric(18,2) not null check (cash >= 0),
  card        numeric(18,2) not null check (card >= 0),
  net_total   numeric(18,2) not null,
  vat_total   numeric(18,2) not null check (vat_total >= 0),
  lines       jsonb not null,
  entry_id    uuid not null,
  document_id uuid,  -- the photo of the Z report, when there is one
  booked_by   uuid,  -- no foreign key, like audit_log
  created_at  timestamptz not null default now(),
  unique (company_id, report_date),
  check (cash + card > 0 and cash + card = net_total + vat_total),
  foreign key (entry_id, company_id) references public.journal_entries (id, company_id),
  foreign key (document_id, company_id) references public.documents (id, company_id)
);

create trigger z_reports_append_only
  before update or delete on public.z_reports
  for each row execute function public.reject_change();
create trigger z_reports_no_truncate
  before truncate on public.z_reports
  for each statement execute function public.reject_change();

alter table public.z_reports enable row level security;
revoke all on public.z_reports from anon, authenticated, service_role;
grant select on public.z_reports to authenticated;
create policy "read own companies" on public.z_reports
  for select to authenticated using (public.company_role(company_id) is not null);
grant select, insert on public.z_reports to ledger_owner;
create policy "ledger functions" on public.z_reports
  for all to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- book_z_report: the admin or the accountant books one day. Amounts are decimal text, never floats.
-- p_sales: [{"rate_code": "standard" | "reduced" | "zero" | "exempt", "gross": "118.00"}, ...], the day's
-- sales per VAT rate with VAT included, as the Z report prints them. The VAT of each rate is computed from
-- the rate valid on the day (vat_rates, never a constant), half up to cents: gross × rate / (100 + rate).
-- A company that isn't VAT-registered sends one line with rate_code null and posts no VAT.
-- The entry: debit cash (posting account "cash") and card (posting account "bank", where card payments
-- arrive), credit p_revenue_account_id with the net per VAT code, credit "vat_output" with the VAT.
-- Returns the z_reports id.
-- Errors: KX006 not the company's admin or accountant; KX010 the day is booked already; KX007 a bad
-- amount, rate or sales list; KX003 the revenue account isn't a postable revenue account of the company,
-- or a posting account is missing; KX001 cash + card isn't the sales total; KX004/KX005 from posting.
-- ---------------------------------------------------------------------------
create function public.book_z_report(p_company_id uuid, p_report_date date, p_cash text, p_card text,
                                     p_sales jsonb, p_revenue_account_id uuid, p_document_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_money      constant text := '^[0-9]{1,16}(\.[0-9]{1,2})?$';
  v_registered boolean;
  v_cash       numeric;
  v_card       numeric;
  v_rows       jsonb := '[]'::jsonb;  -- per rate: rate_code, vat_code_id, gross, net, vat
  v_sale       jsonb;
  v_rate_code  text;
  v_gross      numeric;
  v_rate       numeric;
  v_vat        numeric;
  v_code_id    uuid;
  v_cash_acct  uuid;
  v_bank_acct  uuid;
  v_vat_acct   uuid;
  v_lines      jsonb;
  v_id         uuid := gen_random_uuid();
  v_entry      uuid;
begin
  if coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if p_report_date is null then
    raise exception 'KX007';
  end if;
  if exists (select 1 from public.z_reports z where z.company_id = p_company_id and z.report_date = p_report_date) then
    raise exception 'KX010';
  end if;
  if p_cash is null or p_card is null or btrim(p_cash) !~ v_money or btrim(p_card) !~ v_money
     or jsonb_typeof(p_sales) is distinct from 'array' or jsonb_array_length(p_sales) = 0 then
    raise exception 'KX007';
  end if;
  v_cash := btrim(p_cash)::numeric;
  v_card := btrim(p_card)::numeric;
  select c.vat_registered into v_registered from public.companies c where c.id = p_company_id;

  -- Each rate once, a positive gross, and VAT only for a VAT-registered company.
  for v_sale in select value from jsonb_array_elements(p_sales) loop
    v_rate_code := nullif(v_sale ->> 'rate_code', '');
    if jsonb_typeof(v_sale -> 'gross') is distinct from 'string' or btrim(v_sale ->> 'gross') !~ v_money then
      raise exception 'KX007';
    end if;
    v_gross := btrim(v_sale ->> 'gross')::numeric;
    if v_gross <= 0 or exists (select 1 from jsonb_array_elements(v_rows) r where r ->> 'rate_code' is not distinct from v_rate_code) then
      raise exception 'KX007';
    end if;
    if v_registered then
      if v_rate_code is null then
        raise exception 'KX007';
      end if;
      select v.rate into v_rate from public.vat_rates v
      where v.code = v_rate_code and v.valid_from <= p_report_date and (v.valid_to is null or v.valid_to >= p_report_date)
      order by v.valid_from desc limit 1;
      v_code_id := (select c.id from public.vat_codes c where c.code = public.invoice_vat_code('sales', v_rate_code));
      if v_rate is null or v_code_id is null then
        raise exception 'KX007';
      end if;
      v_vat := round(v_gross * v_rate / (100 + v_rate), 2);
    elsif v_rate_code is not null then
      raise exception 'KX007';
    else
      v_code_id := null;
      v_vat := 0;
    end if;
    v_rows := v_rows || jsonb_build_object('rate_code', v_rate_code, 'vat_code_id', v_code_id,
      'gross', v_gross::numeric(18,2)::text, 'net', (v_gross - v_vat)::numeric(18,2)::text, 'vat', v_vat::numeric(18,2)::text);
  end loop;

  if not exists (select 1 from public.accounts a where a.id = p_revenue_account_id and a.company_id = p_company_id
                 and a.type = 'revenue' and a.is_postable and a.is_active) then
    raise exception 'KX003';
  end if;
  select p.account_id into v_cash_acct from public.posting_accounts p where p.company_id = p_company_id and p.purpose = 'cash';
  select p.account_id into v_bank_acct from public.posting_accounts p where p.company_id = p_company_id and p.purpose = 'bank';
  select p.account_id into v_vat_acct from public.posting_accounts p where p.company_id = p_company_id and p.purpose = 'vat_output';
  if (v_cash > 0 and v_cash_acct is null) or (v_card > 0 and v_bank_acct is null)
     or (v_registered and v_vat_acct is null) then
    raise exception 'KX003';
  end if;

  -- Debit cash and card; credit the net per VAT code and the VAT per VAT code. An unbalanced day
  -- (cash + card isn't the sales total) is KX001 from ledger_post_entry.
  v_lines := '[]'::jsonb;
  if v_cash > 0 then
    v_lines := v_lines || jsonb_build_object('account_id', v_cash_acct, 'debit', v_cash::text, 'credit', '0');
  end if;
  if v_card > 0 then
    v_lines := v_lines || jsonb_build_object('account_id', v_bank_acct, 'debit', v_card::text, 'credit', '0');
  end if;
  select v_lines || coalesce(jsonb_agg(jsonb_build_object('account_id', p_revenue_account_id, 'debit', '0', 'credit', r ->> 'net',
           'vat_code_id', r ->> 'vat_code_id', 'vat_role', case when r ->> 'vat_code_id' is null then null else 'base' end)), '[]'::jsonb)
    into v_lines from jsonb_array_elements(v_rows) r;
  select v_lines || coalesce(jsonb_agg(jsonb_build_object('account_id', v_vat_acct, 'debit', '0', 'credit', r ->> 'vat',
           'vat_code_id', r ->> 'vat_code_id', 'vat_role', 'tax')), '[]'::jsonb)
    into v_lines from jsonb_array_elements(v_rows) r where (r ->> 'vat')::numeric > 0;

  v_entry := public.ledger_post_entry(p_company_id, p_report_date,
    'Raporti Z · ' || to_char(p_report_date, 'DD.MM.YYYY'), v_lines, 'z_report', v_id, null, p_document_id);

  -- The unique day is the last word: of two bookings of the same day at once, the second waits here and
  -- finds the first; its raise undoes its entry too.
  insert into public.z_reports (id, company_id, report_date, cash, card, net_total, vat_total, lines, entry_id, document_id, booked_by)
  select v_id, p_company_id, p_report_date, v_cash, v_card,
         sum((r ->> 'net')::numeric), sum((r ->> 'vat')::numeric), v_rows, v_entry, p_document_id, public.current_user_id()
  from jsonb_array_elements(v_rows) r
  on conflict (company_id, report_date) do nothing;
  if not found then
    raise exception 'KX010';
  end if;
  return v_id;
end;
$$;

alter function public.book_z_report(uuid, date, text, text, jsonb, uuid, uuid) owner to ledger_owner;
revoke all on function public.book_z_report(uuid, date, text, text, jsonb, uuid, uuid) from public, anon, service_role;
grant execute on function public.book_z_report(uuid, date, text, text, jsonb, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The sales book: a Z report's entry is the daily turnover, "1" in the buyer's number column.
-- ---------------------------------------------------------------------------
create or replace view public.vat_book_documents with (security_invoker = true) as
select e.id as entry_id, coalesce(i.number, e.entry_no) as document_no,
       p.name as partner_name, case when e.source = 'z_report' then '1' else p.nui end as partner_nui,
       p.vat_number as partner_vat_number
from public.journal_entries e
left join public.invoices i on e.source = 'invoice' and i.id = e.source_id and i.company_id = e.company_id
left join lateral (
  select l.partner_id from public.journal_lines l
  where l.entry_id = e.id and l.partner_id is not null order by l.line_no limit 1) lp on true
left join public.partners p on p.id = lp.partner_id;
