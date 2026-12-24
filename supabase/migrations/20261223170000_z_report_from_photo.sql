-- Kontix #330: a Z report booked from its photo closes the draft the AI wrote for that photo.
--
-- The AI reads a Z report's totals but writes no lines, so its draft could only be refused, also after the day was
-- booked by hand on "Arka ditore", and an open draft keeps the month from being sealed. Now book_z_report with the
-- document's id answers it: the draft points at the entry and the document is done, in the same transaction.
-- Everything else is as in 20261209120000. Same signature, same codes.
create or replace function public.book_z_report(p_company_id uuid, p_report_date date, p_cash text, p_card text,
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

  -- The photo is answered: its draft, which has no lines of its own, leaves the queue with this entry.
  if p_document_id is not null then
    update public.entry_drafts
    set status = 'posted', entry_id = v_entry, posted_by = public.current_user_id(), posted_at = now()
    where company_id = p_company_id and document_id = p_document_id and source = 'ai' and status = 'draft'
      and unbalanced_reason = 'z_report_not_supported';
    update public.documents set status = 'done' where id = p_document_id and company_id = p_company_id;
  end if;
  return v_id;
end;
$$;
