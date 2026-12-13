-- Kontix #217, part 1: the VAT special cases (notes/product-spec.md, job 5; notes/kosovo-rules.md). The screen
-- asks plain questions and picks one of these VAT codes; vat_case_build checks the case and builds its entry,
-- and vat_case_preview shows that entry before posting (post_vat_case, in the next migration, posts it):
--   1. a service bought abroad, rc_services_abroad: the reverse charge. The VAT is due (sales book column 28,
--      buyer's number 6) and deductible (purchase book column 65), so it nets to zero in the VAT due;
--   2. goods imported, in_import_18 / in_import_8, from the customs document (DUD): the import VAT paid at
--      customs is deductible (purchase book column 35 or 37, seller's number 8);
--   3. a sale without VAT, with its reason: out_export (11), out_services_abroad (10a), out_exempt_credit (10c)
--      or out_exempt (9).
-- The rate is the one valid on the date (vat_rates), never a constant. The VAT lock (KX013) and sealed months
-- (KX004) apply already in the preview.
-- New code KX020: Kontix can't decide the case (the company isn't VAT-registered, or no rate is valid on the
-- date), so the screen says "Pyetni kontabilistin". KX021: a missing or wrong detail.

-- ---------------------------------------------------------------------------
-- vat_case_build: checks a case and returns its entry, without posting. Internal: only vat_case_preview and
-- post_vat_case (next migration) call it. Amounts are decimal text, never floats.
--   p_account_id: what was bought (an expense or asset account), or for a sale the revenue account.
--   p_counter_account_id: who is owed (4020 foreign suppliers, or the bank if paid), or for a sale who pays
--   (a receivable, the bank or the cash).
--   p_vat_paid_from_id: imports only, the bank or cash account the import VAT was paid from at customs.
-- Errors: KX006 not the company's admin or accountant; KX020 not VAT-registered, or no rate on the date;
-- KX021 not a special-case code, or a missing or wrong detail; KX007 a bad amount (or VAT that rounds to 0);
-- KX003 a wrong or missing account; KX005/KX004 no open month for the date; KX013 the month's VAT is filed.
-- ---------------------------------------------------------------------------
create function public.vat_case_build(p_company_id uuid, p_vat_code text, p_entry_date date, p_document_no text,
                                      p_partner_name text, p_partner_nui text, p_reason text, p_amount text,
                                      p_account_id uuid, p_counter_account_id uuid, p_vat_paid_from_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_code      record;
  v_doc       text := btrim(p_document_no);
  v_partner   text := btrim(p_partner_name);
  v_nui       text := nullif(btrim(p_partner_nui), '');
  v_reason    text := nullif(btrim(p_reason), '');
  v_base      numeric;
  v_rate      numeric := 0;
  v_vat       numeric := 0;
  v_vat_in    uuid;
  v_vat_out   uuid;
  v_period    record;
  v_lines     jsonb;
  v_desc      text;
begin
  if coalesce(public.company_role(p_company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  select c.id, c.code, c.kind, c.vat_rate_code, c.atk_box into v_code
  from public.vat_codes c where c.code = p_vat_code and c.kind in ('reverse_charge', 'import', 'exempt');
  if v_code.id is null then
    raise exception 'KX021';
  end if;
  if not coalesce((select c.vat_registered from public.companies c where c.id = p_company_id), false) then
    raise exception 'KX020';
  end if;

  -- The details: a date, a document number and a partner; a sale's reason; a buyer's NUI only on a sale.
  if p_entry_date is null or coalesce(v_doc, '') = '' or length(v_doc) > 100
     or coalesce(v_partner, '') = '' or length(v_partner) > 200
     or (v_nui is not null and (v_code.kind <> 'exempt' or v_nui !~ '^[0-9]{9}$'))
     or (v_code.kind = 'exempt' and v_reason is null) or length(v_reason) > 300 then
    raise exception 'KX021';
  end if;
  -- The text is checked before the cast, as in ledger_post_entry.
  if p_amount is null or btrim(p_amount) !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' then
    raise exception 'KX007';
  end if;
  v_base := btrim(p_amount)::numeric;
  if v_base <= 0 then
    raise exception 'KX007';
  end if;

  -- The VAT: the rate valid on the date, half up to cents. A sale without VAT has none.
  if v_code.kind <> 'exempt' then
    select r.rate into v_rate from public.vat_rates r
    where r.code = v_code.vat_rate_code and r.valid_from <= p_entry_date
      and (r.valid_to is null or r.valid_to >= p_entry_date)
    order by r.valid_from desc limit 1;
    if v_rate is null then
      raise exception 'KX020';
    end if;
    v_vat := round(v_base * v_rate / 100, 2);
    if v_vat <= 0 then
      raise exception 'KX007';
    end if;
  end if;

  -- The accounts: the company's, postable and active, of the right type, never the VAT accounts, all different.
  select p.account_id into v_vat_in from public.posting_accounts p where p.company_id = p_company_id and p.purpose = 'vat_input';
  select p.account_id into v_vat_out from public.posting_accounts p where p.company_id = p_company_id and p.purpose = 'vat_output';
  if v_vat_in is null or v_vat_out is null
     or p_account_id is not distinct from p_counter_account_id
     or (v_code.kind = 'import') <> (p_vat_paid_from_id is not null)
     or p_vat_paid_from_id in (p_account_id, p_counter_account_id)
     or not exists (select 1 from public.accounts a where a.id = p_account_id and a.company_id = p_company_id
                      and a.is_postable and a.is_active and a.id not in (v_vat_in, v_vat_out)
                      and a.type = any (case when v_code.kind = 'exempt' then array['revenue'] else array['expense', 'asset'] end))
     or not exists (select 1 from public.accounts a where a.id = p_counter_account_id and a.company_id = p_company_id
                      and a.is_postable and a.is_active and a.id not in (v_vat_in, v_vat_out)
                      and a.type = any (case when v_code.kind = 'exempt' then array['asset'] else array['liability', 'asset'] end))
     or (p_vat_paid_from_id is not null and not exists (
           select 1 from public.accounts a where a.id = p_vat_paid_from_id and a.company_id = p_company_id
             and a.is_postable and a.is_active and a.id not in (v_vat_in, v_vat_out) and a.type in ('asset', 'liability'))) then
    raise exception 'KX003';
  end if;

  -- The month: open, and its VAT return not filed. ledger_post_entry checks both again.
  select p.id, p.status into v_period from public.periods p
  where p.company_id = p_company_id and p.year = extract(year from p_entry_date)::int
    and p.month = extract(month from p_entry_date)::int;
  if v_period.id is null then
    raise exception 'KX005';
  end if;
  if v_period.status <> 'open' then
    raise exception 'KX004';
  end if;
  if exists (select 1 from public.vat_returns r where r.company_id = p_company_id and r.period_id = v_period.id) then
    raise exception 'KX013';
  end if;

  -- The entry.
  if v_code.kind = 'reverse_charge' then
    -- Debit the service, credit the supplier; the VAT both deductible (input) and due (output).
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', p_account_id, 'debit', v_base::text, 'credit', '0', 'vat_code_id', v_code.id, 'vat_role', 'base'),
      jsonb_build_object('account_id', p_counter_account_id, 'debit', '0', 'credit', v_base::text),
      jsonb_build_object('account_id', v_vat_in, 'debit', v_vat::text, 'credit', '0', 'vat_code_id', v_code.id, 'vat_role', 'tax'),
      jsonb_build_object('account_id', v_vat_out, 'debit', '0', 'credit', v_vat::text, 'vat_code_id', v_code.id, 'vat_role', 'tax'));
    v_desc := 'Shërbim nga jashtë · ' || v_partner || ' · ' || v_doc;
  elsif v_code.kind = 'import' then
    -- Debit the goods, credit the supplier; the import VAT deductible, paid at customs.
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', p_account_id, 'debit', v_base::text, 'credit', '0', 'vat_code_id', v_code.id, 'vat_role', 'base'),
      jsonb_build_object('account_id', p_counter_account_id, 'debit', '0', 'credit', v_base::text),
      jsonb_build_object('account_id', v_vat_in, 'debit', v_vat::text, 'credit', '0', 'vat_code_id', v_code.id, 'vat_role', 'tax'),
      jsonb_build_object('account_id', p_vat_paid_from_id, 'debit', '0', 'credit', v_vat::text));
    v_desc := 'Import · DUD ' || v_doc || ' · ' || v_partner;
  else
    -- Debit who pays, credit the revenue in the sale's column; no VAT line.
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', p_counter_account_id, 'debit', v_base::text, 'credit', '0'),
      jsonb_build_object('account_id', p_account_id, 'debit', '0', 'credit', v_base::text, 'vat_code_id', v_code.id, 'vat_role', 'base'));
    v_desc := 'Shitje pa TVSH · ' || v_partner || ' · ' || v_doc;
  end if;

  return jsonb_build_object(
    'kind', v_code.kind, 'vat_code', v_code.code, 'vat_code_id', v_code.id, 'atk_box', v_code.atk_box,
    'rate', v_rate::numeric(5,2)::text, 'base', v_base::numeric(18,2)::text, 'vat', v_vat::numeric(18,2)::text,
    'entry_date', p_entry_date, 'period_id', v_period.id, 'description', v_desc,
    'document_no', v_doc, 'partner_name', v_partner, 'partner_nui', v_nui, 'reason', v_reason, 'lines', v_lines);
end;
$$;

alter function public.vat_case_build(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid) owner to ledger_owner;
revoke all on function public.vat_case_build(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- vat_case_preview: the entry the case would post, with each line's account, for the screen to show
-- before posting. Same arguments and errors as vat_case_build.
-- ---------------------------------------------------------------------------
create function public.vat_case_preview(p_company_id uuid, p_vat_code text, p_entry_date date, p_document_no text,
                                        p_partner_name text, p_partner_nui text, p_reason text, p_amount text,
                                        p_account_id uuid, p_counter_account_id uuid, p_vat_paid_from_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_case jsonb := public.vat_case_build(p_company_id, p_vat_code, p_entry_date, p_document_no, p_partner_name,
                                        p_partner_nui, p_reason, p_amount, p_account_id, p_counter_account_id,
                                        p_vat_paid_from_id);
begin
  return v_case - 'vat_code_id' - 'period_id' || jsonb_build_object('lines', (
    select jsonb_agg(jsonb_build_object('account_id', a.id, 'code', a.code, 'name_sq', a.name_sq, 'name_en', a.name_en,
             'debit', (l.value ->> 'debit')::numeric(18,2)::text, 'credit', (l.value ->> 'credit')::numeric(18,2)::text,
             'vat_role', l.value ->> 'vat_role') order by l.ordinality)
    from jsonb_array_elements(v_case -> 'lines') with ordinality l
    join public.accounts a on a.id = (l.value ->> 'account_id')::uuid));
end;
$$;

alter function public.vat_case_preview(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid) owner to ledger_owner;
revoke all on function public.vat_case_preview(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid)
  from public, anon, service_role;
grant execute on function public.vat_case_preview(uuid, text, date, text, text, text, text, text, uuid, uuid, uuid)
  to authenticated;
