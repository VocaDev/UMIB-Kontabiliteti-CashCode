-- Kontix #237: a bill with the line's amount and its number in the line's text is always suggested.
-- Until now two such bills never were:
--   * a bill paid later than 3 days after its due date (or after its own date, when it has none);
--   * a bill approved from a document ("Po"): it is on the payables account with its supplier, but it has no
--     invoice row (#214), so nothing was found for it.
-- And the number was looked for in the reference and the counterparty only, not in the statement's description.
--
-- suggest_bank_matches, on top of 20261129120000:
--   * the text of a line includes its description from the import row;
--   * the number counts as a whole word: 'K-77' isn't found in 'K-777';
--   * the number in the text is enough after the date window too, reason 'amount_reference'. That is
--     'decide', never 'safe': "Prano të sigurtat" still needs the amount, the date and the number or NUI;
--   * a new kind 'bill': the entry of an approved bill with that amount on the payables account, while its
--     supplier is still owed at least that much without an invoice (supplier_unbilled_balances).
-- reconcile_bank_line: p_entry_id may also be such a bill. It posts the payment, debit payables with the
-- supplier and credit bank, through ledger_post_entry. Same signature, same codes (KX006, KX007, KX010).

grant select on public.import_rows to ledger_owner;
create policy "ledger reads import rows" on public.import_rows
  for select to ledger_owner using (true);

-- A document number as a regular expression that finds it as a whole word in a line's lower-case text.
-- Null (finds nothing) without a number. Every character that isn't a letter or a digit is escaped.
create function public.bank_number_pattern(p_number text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '(^|[^[:alnum:]])' || regexp_replace(lower(nullif(btrim(p_number), '')), '([^[:alnum:]])', '\\\1', 'g') || '($|[^[:alnum:]])';
$$;
revoke all on function public.bank_number_pattern(text) from public, anon, authenticated, service_role;
grant execute on function public.bank_number_pattern(text) to ledger_owner;

create or replace function public.suggest_bank_matches(p_bank_account_id uuid)
returns table (bank_line_id uuid, booking_date date, amount numeric, reference text, grp text, kind text,
               invoice_id uuid, entry_id uuid, document_no text, partner_name text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_bank     record;
  v_payables uuid;
begin
  select a.company_id, a.account_id into v_bank from public.bank_accounts a where a.id = p_bank_account_id;
  if v_bank.company_id is null or public.company_role(v_bank.company_id) is null then
    raise exception 'KX006';
  end if;
  select p.account_id into v_payables from public.posting_accounts p
  where p.company_id = v_bank.company_id and p.purpose = 'payables';

  return query
  with l as (
    -- Everything the statement says about the line: its description stays on the import row
    select b.id, b.booking_date, b.amount, b.reference,
           lower(concat_ws(' ', b.reference, b.counterparty, r.fields ->> 'description')) as text
    from public.bank_lines b
    left join public.bank_statements st on st.id = b.statement_id
    left join public.import_rows r on r.batch_id = st.batch_id and r.row_no = b.row_no
    where b.bank_account_id = p_bank_account_id and b.status <> 'reconciled'
  ), o as (
    select i.invoice_id, i.kind, i.partner_id, i.number, i.issue_date, coalesce(i.due_date, i.issue_date) + 3 as until,
           i.amount_open, public.bank_number_pattern(i.number) as pattern
    from public.invoice_open_amounts i
    where i.company_id = v_bank.company_id and i.amount_open > 0
  ), bills as (
    -- A bill approved from a document: on the payables account with its supplier, but with no invoice row
    select e.id as entry_id, jl.partner_id, jl.credit as amount, e.entry_date,
           coalesce(nullif(btrim(d.ai_fields -> 'fields' ->> 'document_number'), ''), e.entry_no) as number,
           public.bank_number_pattern(d.ai_fields -> 'fields' ->> 'document_number') as pattern
    from public.entry_drafts d
    join public.journal_entries e on e.id = d.entry_id and e.source = 'ai'
    join public.journal_lines jl on jl.entry_id = e.id and jl.account_id = v_payables and jl.credit > 0
    join public.supplier_unbilled_balances(v_bank.company_id) u
      on u.partner_id is not distinct from jl.partner_id and u.amount >= jl.credit
    where d.company_id = v_bank.company_id and d.source = 'ai' and d.status = 'posted'
      and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
  ), c as (
    select l.id as line_id, 'invoice'::text as kind, o.invoice_id, null::uuid as entry_id, o.number as document_no,
           p.name as partner_name,
           case when l.booking_date > o.until then 'amount_reference'
                when l.text ~ o.pattern then 'amount_date_reference'
                when p.nui is not null and position(p.nui in l.text) > 0 then 'amount_date_nui'
                else 'amount_date' end as reason
    from l
    join o on o.amount_open = abs(l.amount) and (l.amount > 0) = (o.kind = 'sales')
      and l.booking_date >= o.issue_date and (l.booking_date <= o.until or l.text ~ o.pattern)
    join public.partners p on p.id = o.partner_id
    union all
    select l.id, 'bill', null, b.entry_id, b.number, p.name,
           case when l.booking_date > b.entry_date + 3 then 'amount_reference'
                when l.text ~ b.pattern then 'amount_date_reference'
                when p.nui is not null and position(p.nui in l.text) > 0 then 'amount_date_nui'
                else 'amount_date' end
    from l
    join bills b on b.amount = -l.amount
      and l.booking_date >= b.entry_date and (l.booking_date <= b.entry_date + 3 or l.text ~ b.pattern)
    left join public.partners p on p.id = b.partner_id
    union all
    select l.id, 'entry', null, e.id, e.entry_no, p.name,
           case when p.nui is not null and position(p.nui in l.text) > 0 then 'amount_date_nui'
                else 'amount_date' end
    from l
    join public.journal_lines jl on jl.company_id = v_bank.company_id and jl.account_id = v_bank.account_id
      and jl.debit - jl.credit = l.amount
    join public.journal_entries e on e.id = jl.entry_id and abs(e.entry_date - l.booking_date) <= 3
      and e.reversal_of is null
      and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      and not exists (select 1 from public.bank_matches m where m.entry_id = e.id)
    left join public.partners p on p.id = jl.partner_id
  )
  select l.id, l.booking_date, l.amount, l.reference,
         case when c.reason in ('amount_date_reference', 'amount_date_nui') and count(*) over (partition by l.id) = 1 then 'safe' else 'decide' end,
         c.kind, c.invoice_id, c.entry_id, c.document_no, c.partner_name, c.reason
  from c join l on l.id = c.line_id
  order by l.booking_date, l.id, c.document_no;
end;
$$;

create or replace function public.reconcile_bank_line(
  p_bank_line_id uuid,
  p_invoice_id   uuid default null,
  p_entry_id     uuid default null,
  p_account_id   uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line   record;
  v_inv    record;
  v_bank   uuid;  -- the bank's ledger account
  v_main   uuid;
  v_open   numeric;
  v_bill   record;  -- an approved bill with no invoice row
  v_bill_entry uuid;
  v_amt    text;
  v_entry  uuid;
  v_posted boolean := true;
  v_user   uuid := public.current_user_id();
begin
  select b.*, a.account_id as bank_account into v_line
  from public.bank_lines b join public.bank_accounts a on a.id = b.bank_account_id
  where b.id = p_bank_line_id
  for update of b;
  if v_line.id is null or coalesce(public.company_role(v_line.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_line.status = 'reconciled' or exists (select 1 from public.bank_matches m where m.bank_line_id = v_line.id) then
    raise exception 'KX010';
  end if;
  if num_nonnulls(p_invoice_id, p_entry_id, p_account_id) <> 1 then
    raise exception 'KX007';
  end if;
  v_bank := v_line.bank_account;
  v_amt := abs(v_line.amount)::numeric(18,2)::text;

  if p_invoice_id is not null then
    -- Pays an open invoice: money in for a sale, out for a purchase, never more than is open.
    select i.* into v_inv from public.invoices i where i.id = p_invoice_id for update;
    if v_inv.id is null or v_inv.company_id <> v_line.company_id then
      raise exception 'KX006';
    end if;
    select o.amount_open into v_open from public.invoice_open_amounts o where o.invoice_id = v_inv.id;
    if v_open is null or abs(v_line.amount) > v_open or (v_line.amount > 0) <> (v_inv.kind = 'sales')
       or v_line.booking_date < v_inv.issue_date then
      raise exception 'KX007';
    end if;
    select p.account_id into v_main from public.posting_accounts p
    where p.company_id = v_line.company_id
      and p.purpose = case when v_inv.kind = 'sales' then 'receivables' else 'payables' end;
    if v_main is null then
      raise exception 'KX003';
    end if;
    v_entry := public.ledger_post_entry(v_line.company_id, v_line.booking_date,
      case when v_inv.kind = 'sales' then 'Arkëtim i ' else 'Pagesë e ' end || v_inv.number || ' · '
        || (select p.name from public.partners p where p.id = v_inv.partner_id) || ' (banka)',
      jsonb_build_array(
        jsonb_build_object('account_id', case when v_inv.kind = 'sales' then v_bank else v_main end,
                           'partner_id', v_inv.partner_id, 'debit', v_amt),
        jsonb_build_object('account_id', case when v_inv.kind = 'sales' then v_main else v_bank end,
                           'partner_id', v_inv.partner_id, 'credit', v_amt)),
      'bank', v_line.id, null, null);
    insert into public.invoice_payments (company_id, invoice_id, entry_id, amount, paid_on, method, request_id, created_by)
    values (v_line.company_id, v_inv.id, v_entry, abs(v_line.amount), v_line.booking_date, 'bank', v_line.id, v_user);

  elsif p_entry_id is not null then
    -- Links to an entry already on the bank account, with the same amount: nothing is posted. Not a
    -- reversed entry, and not a Storno: the two cancel out in the books.
    if not exists (select 1 from public.journal_entries e where e.id = p_entry_id and e.company_id = v_line.company_id) then
      raise exception 'KX006';
    end if;
    if exists (select 1 from public.bank_matches m where m.entry_id = p_entry_id) then
      raise exception 'KX010';
    end if;
    select e.id, e.entry_date, jl.partner_id, p.name,
           coalesce(nullif(btrim(d.ai_fields -> 'fields' ->> 'document_number'), ''), e.entry_no) as number,
           jl.account_id as payables
    into v_bill
    from public.journal_entries e
    join public.entry_drafts d on d.entry_id = e.id and d.source = 'ai'
    join public.posting_accounts a on a.company_id = e.company_id and a.purpose = 'payables'
    join public.journal_lines jl on jl.entry_id = e.id and jl.account_id = a.account_id and jl.credit = -v_line.amount
    left join public.partners p on p.id = jl.partner_id
    where e.id = p_entry_id and e.source = 'ai'
      and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      and not exists (select 1 from public.journal_lines b where b.entry_id = e.id and b.account_id = v_bank)
    limit 1;

    if v_bill.id is not null then
      v_bill_entry := v_bill.id;
      -- Pays a bill approved from a document: it is owed on the payables account, with no invoice row. The same
      -- lock and the same limit as pay_supplier_balance, so the two together never pay more than is owed.
      if v_line.booking_date < v_bill.entry_date then
        raise exception 'KX007';
      end if;
      perform pg_advisory_xact_lock(hashtextextended(v_line.company_id::text || '/' || coalesce(v_bill.partner_id::text, '-'), 0));
      if not exists (select 1 from public.supplier_unbilled_balances(v_line.company_id) u
                     where u.partner_id is not distinct from v_bill.partner_id and u.amount >= abs(v_line.amount)) then
        raise exception 'KX007';
      end if;
      v_entry := public.ledger_post_entry(v_line.company_id, v_line.booking_date,
        'Pagesë e ' || v_bill.number || coalesce(' · ' || v_bill.name, '') || ' (banka)',
        jsonb_build_array(
          jsonb_build_object('account_id', v_bill.payables, 'partner_id', v_bill.partner_id, 'debit', v_amt),
          jsonb_build_object('account_id', v_bank, 'partner_id', v_bill.partner_id, 'credit', v_amt)),
        'bank', v_line.id, null, null);
    elsif not exists (select 1 from public.journal_lines jl
                   where jl.entry_id = p_entry_id and jl.account_id = v_bank and jl.debit - jl.credit = v_line.amount)
       or exists (select 1 from public.journal_entries r where r.reversal_of = p_entry_id)
       or exists (select 1 from public.journal_entries e where e.id = p_entry_id and e.reversal_of is not null) then
      raise exception 'KX007';
    else
      v_entry := p_entry_id;
      v_posted := false;
    end if;

  else
    -- Posts the line against another account of the company, without VAT (ledger_post_entry checks
    -- it: KX003). The bank's own account would post bank against bank and change nothing.
    if p_account_id = v_bank then
      raise exception 'KX007';
    end if;
    v_entry := public.ledger_post_entry(v_line.company_id, v_line.booking_date,
      coalesce(v_line.reference, v_line.counterparty, 'Lëvizje bankare'),
      jsonb_build_array(
        jsonb_build_object('account_id', case when v_line.amount > 0 then v_bank else p_account_id end, 'debit', v_amt),
        jsonb_build_object('account_id', case when v_line.amount > 0 then p_account_id else v_bank end, 'credit', v_amt)),
      'bank', v_line.id, null, null);
  end if;

  -- Two reconciles of one entry at the same time: the second hits the unique index, KX010 too.
  begin
    insert into public.bank_matches (company_id, bank_line_id, invoice_id, entry_id, posted, amount, accepted_by)
    values (v_line.company_id, v_line.id, p_invoice_id, v_entry, v_posted, v_line.amount, v_user);
  exception when unique_violation then
    raise exception 'KX010';
  end;
  update public.bank_lines set status = 'reconciled' where id = v_line.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_line.company_id, v_user, 'user', 'reconcile', 'bank_lines', v_line.id,
    jsonb_build_object('invoice_id', p_invoice_id, 'entry_id', v_entry, 'account_id', p_account_id, 'posted', v_posted,
      'bill_entry_id', v_bill_entry));

  return jsonb_build_object('bank_line_id', v_line.id, 'invoice_id', p_invoice_id, 'entry_id', v_entry,
    'posted', v_posted, 'amount', v_line.amount::numeric(18,2)::text);
end;
$$;

-- create or replace keeps the owner and the rights; they are restated so this file reads on its own.
alter function public.suggest_bank_matches(uuid) owner to ledger_owner;
alter function public.reconcile_bank_line(uuid, uuid, uuid, uuid) owner to ledger_owner;
revoke all on function public.suggest_bank_matches(uuid) from public, anon, service_role;
revoke all on function public.reconcile_bank_line(uuid, uuid, uuid, uuid) from public, anon, service_role;
grant execute on function public.suggest_bank_matches(uuid) to authenticated;
grant execute on function public.reconcile_bank_line(uuid, uuid, uuid, uuid) to authenticated;
