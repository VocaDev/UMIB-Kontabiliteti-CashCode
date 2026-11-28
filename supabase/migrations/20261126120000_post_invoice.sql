-- Kontix #155, part 1: post_invoice. A draft invoice becomes a posted one in one transaction:
-- its lines are recomputed, a sales invoice gets the next number of its year, and the entry is
-- posted through ledger_post_entry with source 'invoice'. The signature was agreed in #155.

-- ---------------------------------------------------------------------------
-- invoice_counters: sales invoice numbers restart each year (SH-2026-0001), like entry_counters.
-- post_invoice moves the counter inside its transaction, so a failed post gives the number back.
-- ---------------------------------------------------------------------------
create table public.invoice_counters (
  company_id uuid not null references public.companies (id),
  year       int not null check (year between 2000 and 2100),
  last_no    bigint not null check (last_no > 0),
  primary key (company_id, year)
);

alter table public.invoice_counters enable row level security;
revoke all on public.invoice_counters from anon, authenticated, service_role;
grant select, insert, update on public.invoice_counters to ledger_owner;
create policy "ledger keeps the counters" on public.invoice_counters
  for all to ledger_owner using (true) with check (true);

-- A draft sale can't carry a number of the SH- series: only post_invoice gives those. A draft typed
-- as SH-2026-0005 would collide with the sale that reaches 0005 (23505), and because the counter
-- rolls back with the refused post, every later sale of the company would fail too.
alter table public.invoices add constraint invoices_draft_sale_number_check
  check (kind <> 'sales' or status = 'posted' or number !~ '^SH-');

-- post_invoice reads whether the company is VAT-registered: these two columns only.
grant select (id, vat_registered) on public.companies to ledger_owner;
create policy "ledger reads the VAT status" on public.companies
  for select to ledger_owner using (true);

-- post_invoice rewrites net and vat of a draft's lines. The trigger of #52 still freezes the lines
-- once the invoice is posted.
grant update (net, vat) on public.invoice_lines to ledger_owner;
create policy "ledger recomputes draft lines" on public.invoice_lines
  for update to ledger_owner using (true) with check (true);

-- ---------------------------------------------------------------------------
-- The VAT code of an invoice line, from the kind of invoice and the code of its VAT rate.
-- A first mapping, to confirm with an accountant like the vat_codes themselves.
-- ---------------------------------------------------------------------------
create function public.invoice_vat_code(p_kind text, p_rate_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_rate_code is null then null
    when p_kind = 'sales' then case p_rate_code
      when 'standard' then 'out_18' when 'reduced' then 'out_8'
      when 'zero' then 'out_exempt_credit' when 'exempt' then 'out_exempt' end
    else case p_rate_code
      when 'standard' then 'in_18' when 'reduced' then 'in_8' else 'in_vat_free' end
  end;
$$;

-- ---------------------------------------------------------------------------
-- post_invoice
-- ---------------------------------------------------------------------------
create function public.post_invoice(p_invoice_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv       record;
  v_line      record;
  v_sales     boolean;
  v_net       numeric;
  v_vat       numeric;
  v_main      uuid;  -- receivables for a sale, payables for a purchase
  v_vat_acct  uuid;  -- vat_output for a sale, vat_input for a purchase
  v_year      int;
  v_no        bigint;
  v_number    text;
  v_lines     jsonb;
  v_entry_id  uuid;
begin
  -- The invoice, locked, so two posts of the same invoice take turns and the second finds it posted.
  -- An unknown invoice and one of another company look the same to the caller.
  select i.* into v_inv from public.invoices i where i.id = p_invoice_id for update;
  if v_inv.id is null or coalesce(public.company_role(v_inv.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_inv.status = 'posted' then
    raise exception 'KX010';
  end if;
  v_sales := v_inv.kind = 'sales';

  if not exists (select 1 from public.invoice_lines l where l.invoice_id = v_inv.id) then
    raise exception 'KX002';
  end if;
  if exists (select 1 from public.invoice_lines l where l.invoice_id = v_inv.id and l.account_id is null) then
    raise exception 'KX003';
  end if;
  -- A company that isn't VAT-registered charges and deducts no VAT: a line with a VAT rate is
  -- refused here too, not only in the form.
  if not (select c.vat_registered from public.companies c where c.id = v_inv.company_id)
     and exists (select 1 from public.invoice_lines l where l.invoice_id = v_inv.id and l.vat_rate_id is not null) then
    raise exception 'KX007';
  end if;

  -- Recompute every line, ignoring what was saved: the net is quantity times price rounded to
  -- cents (half up), then the VAT of that net at the rate valid on the issue date, rounded the same way.
  for v_line in
    select l.id, l.vat_rate_id, round(l.quantity * l.unit_price, 2) as net, rv.rate
    from public.invoice_lines l
    left join public.vat_rates rl on rl.id = l.vat_rate_id
    left join lateral (
      select v.rate from public.vat_rates v
      where v.code = rl.code and v.valid_from <= v_inv.issue_date
        and (v.valid_to is null or v.valid_to >= v_inv.issue_date)
      order by v.valid_from desc limit 1) rv on true
    where l.invoice_id = v_inv.id
  loop
    if v_line.net <= 0 or (v_line.vat_rate_id is not null and v_line.rate is null) then
      raise exception 'KX007';
    end if;
    update public.invoice_lines
    set net = v_line.net, vat = coalesce(round(v_line.net * v_line.rate / 100, 2), 0)
    where id = v_line.id;
  end loop;

  select sum(l.net), sum(l.vat) into v_net, v_vat from public.invoice_lines l where l.invoice_id = v_inv.id;

  select p.account_id into v_main from public.posting_accounts p
  where p.company_id = v_inv.company_id and p.purpose = case when v_sales then 'receivables' else 'payables' end;
  select p.account_id into v_vat_acct from public.posting_accounts p
  where p.company_id = v_inv.company_id and p.purpose = case when v_sales then 'vat_output' else 'vat_input' end;
  if v_main is null or (v_vat > 0 and v_vat_acct is null) then
    raise exception 'KX003';
  end if;

  -- The entry: the receivable (or payable) for the gross, one line per account and VAT code for the
  -- net, and one line per VAT code for the VAT. The partner is on every line.
  v_lines := jsonb_build_array(jsonb_build_object(
    'account_id', v_main, 'partner_id', v_inv.partner_id,
    case when v_sales then 'debit' else 'credit' end, (v_net + v_vat)::text));

  select v_lines || coalesce(jsonb_agg(jsonb_build_object(
      'account_id', g.account_id, 'partner_id', v_inv.partner_id,
      case when v_sales then 'credit' else 'debit' end, g.net::text,
      'vat_code_id', g.vat_code_id, 'vat_role', case when g.vat_code_id is null then null else 'base' end)
      order by g.account_code, g.vat_code), '[]'::jsonb)
  into v_lines
  from (
    select l.account_id, a.code as account_code, c.id as vat_code_id, c.code as vat_code, sum(l.net) as net
    from public.invoice_lines l
    join public.accounts a on a.id = l.account_id
    left join public.vat_rates rl on rl.id = l.vat_rate_id
    left join public.vat_codes c on c.code = public.invoice_vat_code(v_inv.kind, rl.code)
    where l.invoice_id = v_inv.id
    group by l.account_id, a.code, c.id, c.code) g;

  select v_lines || coalesce(jsonb_agg(jsonb_build_object(
      'account_id', v_vat_acct, 'partner_id', v_inv.partner_id,
      case when v_sales then 'credit' else 'debit' end, t.vat::text,
      'vat_code_id', t.vat_code_id, 'vat_role', 'tax')
      order by t.vat_code), '[]'::jsonb)
  into v_lines
  from (
    select c.id as vat_code_id, c.code as vat_code, sum(l.vat) as vat
    from public.invoice_lines l
    join public.vat_rates rl on rl.id = l.vat_rate_id
    join public.vat_codes c on c.code = public.invoice_vat_code(v_inv.kind, rl.code)
    where l.invoice_id = v_inv.id
    group by c.id, c.code
    having sum(l.vat) > 0) t;

  -- A sales invoice takes the next number of its issue year in place of its placeholder.
  -- A purchase keeps the supplier's number.
  v_number := v_inv.number;
  if v_sales then
    v_year := extract(year from v_inv.issue_date)::int;
    insert into public.invoice_counters as c (company_id, year, last_no)
    values (v_inv.company_id, v_year, 1)
    on conflict (company_id, year) do update set last_no = c.last_no + 1
    returning c.last_no into v_no;
    v_number := 'SH-' || v_year || '-' || lpad(v_no::text, greatest(4, length(v_no::text)), '0');
  end if;

  v_entry_id := public.ledger_post_entry(
    v_inv.company_id, v_inv.issue_date,
    case when v_sales then 'Faturë shitjeje ' else 'Faturë blerjeje ' end || v_number || ' · '
      || (select p.name from public.partners p where p.id = v_inv.partner_id),
    v_lines, 'invoice', v_inv.id, null, v_inv.document_id);

  update public.invoices
  set number = v_number, net_total = v_net, vat_total = v_vat, gross_total = v_net + v_vat,
      status = 'posted', entry_id = v_entry_id
  where id = v_inv.id;

  return v_entry_id;
end;
$$;

alter function public.invoice_vat_code(text, text) owner to ledger_owner;
alter function public.post_invoice(uuid) owner to ledger_owner;

revoke all on function public.invoice_vat_code(text, text) from public, anon, authenticated, service_role;
revoke all on function public.post_invoice(uuid) from public, anon, service_role;
grant execute on function public.post_invoice(uuid) to authenticated;
