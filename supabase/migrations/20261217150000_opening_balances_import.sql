-- Kontix #232: import the opening balances from a file. The parser and its sample file are in the worker
-- (services/ai/kontix_ai/imports/accounts.py, kind opening_balances, columns code, debit, credit,
-- partner_nui); the import job now reads that kind too. confirm_import posts ONE opening entry for a read
-- batch through the same functions as the opening-balances form (#121): save_draft with source 'opening',
-- then post_draft, so it reaches ledger_post_entry and keeps its draft like the form does.
--   * a row with an account code the company doesn't have, an income or expense account (an opening entry has
--     only balance sheet accounts), or a partner NUI the company doesn't know: KX015;
--   * a bad row (shown with its line number by the import): KX015, as before, and nothing is saved;
--   * debit not equal to credit: KX001 from the ledger, and nothing is saved;
--   * the date is the first day of the first open month, as with the form (KX005 if there is none);
--   * a second opening entry while one that isn't reversed exists, in any year: KX010. Balances are cumulative,
--     so two would count twice. The same batch again is KX010 too;
--   * two imports at once: the second waits for the company's lock, then finds the first one's entry (KX010).

alter table public.import_batches drop constraint import_batches_kind_check;
alter table public.import_batches add constraint import_batches_kind_check
  check (kind in ('bank_statement', 'chart_of_accounts', 'opening_balances'));

-- ---------------------------------------------------------------------------
-- confirm_import, with the opening balances. The bank statement and the chart of accounts are unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.confirm_import(p_batch_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch     record;
  v_user      uuid := auth.uid();
  v_opening   numeric;
  v_closing   numeric;
  v_statement uuid;
  v_added     int := 0;
  v_date      date;
  v_draft     uuid;
  v_entry     uuid;
begin
  select b.* into v_batch from public.import_batches b where b.id = p_batch_id for update;
  if v_batch.id is null or coalesce(public.company_role(v_batch.company_id), '') not in ('admin', 'accountant') then
    raise exception 'KX006';
  end if;
  if v_batch.status = 'confirmed' then
    raise exception 'KX010';
  end if;
  if v_batch.status <> 'ready'
     or exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and r.error_code is not null) then
    raise exception 'KX015';
  end if;

  if v_batch.kind = 'bank_statement' then
    -- Every row must be a real line: a valid date, a non-zero amount with at most 2 decimals, a hash.
    -- The checks never cast text that isn't valid: CASE decides the order, pg_input_is_valid the date.
    if exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and (
         not pg_input_is_valid(coalesce(r.fields ->> 'booking_date', ''), 'date')
         or case when coalesce(r.fields ->> 'amount', '') ~ '^-?\d{1,16}(\.\d{1,2})?$'
                 then (r.fields ->> 'amount')::numeric = 0 else true end
         or coalesce(r.fields ->> 'line_hash', '') = ''))
       or coalesce(v_batch.summary ->> 'opening_balance', '') !~ '^-?\d{1,16}(\.\d{1,2})?$'
       or coalesce(v_batch.summary ->> 'closing_balance', '') !~ '^-?\d{1,16}(\.\d{1,2})?$'
       or not pg_input_is_valid(coalesce(v_batch.summary ->> 'from_date', '2000-01-01'), 'date')
       or not pg_input_is_valid(coalesce(v_batch.summary ->> 'to_date', '2000-01-01'), 'date')
       or v_batch.file_sha256 is null then
      raise exception 'KX015';
    end if;
    v_opening := (v_batch.summary ->> 'opening_balance')::numeric;
    v_closing := (v_batch.summary ->> 'closing_balance')::numeric;
    if v_opening + coalesce((select sum((r.fields ->> 'amount')::numeric) from public.import_rows r
                             where r.batch_id = v_batch.id), 0) <> v_closing then
      raise exception 'KX015';
    end if;
    if exists (select 1 from public.bank_statements s
               where s.company_id = v_batch.company_id and s.file_sha256 = v_batch.file_sha256) then
      raise exception 'KX010';
    end if;

    insert into public.bank_statements (company_id, bank_account_id, batch_id, opening_balance, closing_balance,
      from_date, to_date, file_sha256, created_by)
    values (v_batch.company_id, v_batch.bank_account_id, v_batch.id, v_opening, v_closing,
      (v_batch.summary ->> 'from_date')::date, (v_batch.summary ->> 'to_date')::date, v_batch.file_sha256, v_user)
    returning id into v_statement;

    insert into public.bank_lines (company_id, bank_account_id, statement_id, row_no, booking_date, amount,
      reference, counterparty, line_hash)
    select v_batch.company_id, v_batch.bank_account_id, v_statement, r.row_no, (r.fields ->> 'booking_date')::date,
      (r.fields ->> 'amount')::numeric, nullif(btrim(r.fields ->> 'reference'), ''),
      nullif(btrim(r.fields ->> 'counterparty'), ''), r.fields ->> 'line_hash'
    from public.import_rows r
    where r.batch_id = v_batch.id
    order by r.row_no
    on conflict (bank_account_id, line_hash) do nothing;
    get diagnostics v_added = row_count;
  elsif v_batch.kind = 'opening_balances' then
    -- Every row names a balance sheet account of the company, and its partner (when there is one) by a NUI the
    -- company knows. The amounts are checked by save_draft (KX007) and the balance by the ledger (KX001).
    if exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and (
         not exists (select 1 from public.accounts a
                     where a.company_id = v_batch.company_id and a.code = btrim(coalesce(r.fields ->> 'code', ''))
                       and a.type not in ('revenue', 'expense'))
         or (nullif(btrim(r.fields ->> 'partner_nui'), '') is not null
             and not exists (select 1 from public.partners p
                             where p.company_id = v_batch.company_id and p.nui = btrim(r.fields ->> 'partner_nui')))))
       or not exists (select 1 from public.import_rows r where r.batch_id = v_batch.id) then
      raise exception 'KX015';
    end if;
    -- The opening entry goes on the first day of the first open month, as with the form (#121).
    select make_date(p.year, p.month, 1) into v_date from public.periods p
    where p.company_id = v_batch.company_id and p.status = 'open'
    order by p.year, p.month limit 1;
    if v_date is null then
      raise exception 'KX005';
    end if;
    -- One opening entry per company, whatever its year: one that was reversed doesn't count. The lock is the one
    -- every posting takes (ledger_post_entry), so an opening entry from the form (#121) waits too.
    perform 1 from public.chain_heads h where h.company_id = v_batch.company_id for update;
    if exists (select 1 from public.journal_entries e
               where e.company_id = v_batch.company_id and e.source = 'opening'
                 and not exists (select 1 from public.journal_entries x
                                 where x.company_id = e.company_id and x.reversal_of = e.id)) then
      raise exception 'KX010';
    end if;

    v_draft := public.save_draft(jsonb_build_object(
      'company_id', v_batch.company_id, 'source', 'opening', 'entry_date', v_date,
      'description', 'Gjendja fillestare',
      'lines', (select jsonb_agg(jsonb_build_object(
                  'account_id', (select a.id from public.accounts a
                                 where a.company_id = v_batch.company_id and a.code = btrim(r.fields ->> 'code')),
                  'partner_id', (select p.id from public.partners p
                                 where p.company_id = v_batch.company_id
                                   and p.nui = nullif(btrim(r.fields ->> 'partner_nui'), '')),
                  'debit', r.fields ->> 'debit', 'credit', r.fields ->> 'credit') order by r.row_no)
                from public.import_rows r where r.batch_id = v_batch.id)));
    v_entry := public.post_draft(v_draft);
    select count(*) into v_added from public.journal_lines l where l.entry_id = v_entry;
  else
    if exists (select 1 from public.import_rows r where r.batch_id = v_batch.id and (
         coalesce(btrim(r.fields ->> 'code'), '') = '' or coalesce(btrim(r.fields ->> 'name_sq'), '') = ''
         or coalesce(r.fields ->> 'type', '') not in ('asset', 'liability', 'equity', 'revenue', 'expense'))) then
      raise exception 'KX015';
    end if;
    insert into public.accounts (company_id, code, name_sq, name_en, type)
    select v_batch.company_id, btrim(r.fields ->> 'code'), btrim(r.fields ->> 'name_sq'),
      nullif(btrim(r.fields ->> 'name_en'), ''), r.fields ->> 'type'
    from public.import_rows r
    where r.batch_id = v_batch.id
    order by r.row_no
    on conflict (company_id, code) do nothing;
    get diagnostics v_added = row_count;
  end if;

  update public.import_batches set status = 'confirmed' where id = v_batch.id;
  insert into public.audit_log (company_id, user_id, actor, action, entity, entity_id, data)
  values (v_batch.company_id, v_user, 'user', 'import', 'import_batches', v_batch.id,
          jsonb_strip_nulls(jsonb_build_object('kind', v_batch.kind, 'added', v_added, 'entry_id', v_entry)));
  return v_added;
end;
$$;
