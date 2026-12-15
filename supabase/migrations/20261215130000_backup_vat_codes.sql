-- Kontix #232: the backup also carries the two global VAT lists, so a restore can find the codes again.
-- vat_codes and vat_rates get their ids from gen_random_uuid() when the migrations run, so every database
-- has other ids for the same codes. A company's rows keep the old ids (journal_lines.vat_code_id,
-- invoice_lines.vat_rate_id, ...), and verify_chain reads the code through that id. With vat_codes.csv and
-- vat_rates.csv in the ZIP, scripts/restore_backup.py maps each old id to this database's id by its code
-- (and valid_from for a rate). backup.py writes every table it gets, so it needs no change.
-- Only the two lists are added; everything else is backup_data of #128 as it was.

create or replace function public.backup_data(p_job_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_job    public.jobs;
  v_table  text;
  v_rows   jsonb;
  v_tables jsonb;
  v_chain  jsonb;
begin
  select * into v_job from public.jobs j
  where j.id = p_job_id and j.type = 'export_backup' and j.status = 'running';
  if not found then
    raise exception 'KX006';
  end if;

  select jsonb_build_object('companies', coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)) into v_tables
  from public.companies c where c.id = v_job.company_id;

  -- The global VAT lists, whole (a few rows, the same for every company): the restore maps ids by code.
  v_tables := v_tables || jsonb_build_object(
    'vat_codes', (select coalesce(jsonb_agg(to_jsonb(v) order by v.code), '[]'::jsonb) from public.vat_codes v),
    'vat_rates', (select coalesce(jsonb_agg(to_jsonb(r) order by r.code, r.valid_from), '[]'::jsonb) from public.vat_rates r));

  for v_table in
    select c.relname
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    join pg_catalog.pg_attribute a on a.attrelid = c.oid
    where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attname = 'company_id' and not a.attisdropped
    order by c.relname
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.company_id = $1', v_table)
      into v_rows using v_job.company_id;
    v_tables := v_tables || jsonb_build_object(v_table, v_rows);
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('seq', e.seq, 'entry_no', e.entry_no, 'prev_hash', e.prev_hash,
           'hash', e.hash,
           'text', public.ledger_canonical_text(e.company_id, e.seq, e.entry_no, e.entry_date, e.description,
             e.reversal_of, e.prev_hash, coalesce((
               select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'account_code', a.code,
                 'partner_id', l.partner_id, 'debit', l.debit::text, 'credit', l.credit::text,
                 'vat_code', vc.code, 'vat_role', l.vat_role))
               from public.journal_lines l
               join public.accounts a on a.id = l.account_id
               left join public.vat_codes vc on vc.id = l.vat_code_id
               where l.entry_id = e.id), '[]'::jsonb)))
         order by e.seq), '[]'::jsonb)
    into v_chain
  from public.journal_entries e where e.company_id = v_job.company_id;

  return jsonb_build_object('company_id', v_job.company_id, 'tables', v_tables, 'chain', v_chain);
end;
$$;
revoke all on function public.backup_data(uuid) from public, anon, authenticated, service_role;
grant execute on function public.backup_data(uuid) to kontix_worker;
