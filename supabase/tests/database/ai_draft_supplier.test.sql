-- Kontix #214, part 1: an approved AI document puts its supplier on the entry. post_draft finds the
-- partner by NUI, then by exact name, or creates it, and puts it on every line; Shpenzimet's partner
-- balances then show the bill. Only the company's own partners are used, and another company can't approve.
-- The owner's own "Po" is in owner_drafts.test.sql.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('6a000000-0000-0000-0000-00000000000a', 'a@ai-supplier.test'),
  ('6a000000-0000-0000-0000-00000000000b', 'b@ai-supplier.test'),
  ('6a000000-0000-0000-0000-00000000000d', 'o@ai-supplier.test');
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', '810000000', null, true, '330000000', 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '6a000000-0000-0000-0000-00000000000d', 'owner');
-- Partners Furra already has: a supplier by name only, and a customer with a NUI.
insert into public.partners (id, company_id, name, nui, kind) values
  ('6c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Rryma KESCO', null, 'supplier'),
  ('6c000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Hotel Bjeshka', '811000002', 'customer');

-- An AI draft of a 118.00 bill (100.00 + 18.00 VAT, owed to the supplier) as the worker writes it: the
-- supplier only in ai_fields, no partner on the lines (or on one line, when p_partner is given).
create function pg_temp.ai_bill(p_company text, p_name text, p_nui text, p_partner uuid default null, p_source text default 'ai')
returns uuid language plpgsql as $$
declare
  v_id uuid;
  v_company uuid := current_setting(p_company)::uuid;
begin
  insert into public.entry_drafts (company_id, source, status, entry_date, description, ai_fields)
  values (v_company, p_source, 'draft', '2026-10-12', 'Fatura e lexuar nga AI',
          case when p_source = 'ai' then jsonb_build_object('fields', jsonb_strip_nulls(jsonb_build_object(
            'supplier_name', p_name, 'supplier_nui', p_nui, 'total_gross', '118.00')), 'confidence', '{}'::jsonb) end)
  returning id into v_id;
  insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, vat_code_id, vat_role)
  select v_id, v_company, l.n, (select id from public.accounts where company_id = v_company and code = l.code), l.partner, l.debit, l.credit,
         (select id from public.vat_codes where code = l.vat), l.role
  from (values (1, '6600', null::uuid, 100.00, 0.00, 'in_18', 'base'),
               (2, '4710', null::uuid, 18.00, 0.00, 'in_18', 'tax'),
               (3, '4010', p_partner, 0.00, 118.00, null, null)) as l (n, code, partner, debit, credit, vat, role);
  return v_id;
end;
$$;
-- The partner on each line of a draft's entry, as "name/nui" (or "-"), in line order.
create function pg_temp.partners_of(p_draft uuid) returns text language sql as $$
  select string_agg(coalesce(p.name || '/' || coalesce(p.nui, '-'), '-'), ',' order by l.line_no)
  from public.entry_drafts d join public.journal_lines l on l.entry_id = d.entry_id
  left join public.partners p on p.id = l.partner_id where d.id = p_draft;
$$;
grant execute on function pg_temp.partners_of(uuid) to authenticated;

select set_config('test.new', pg_temp.ai_bill('test.furra', '  Libraria Dukagjini ', '811 000 777')::text, true);
select set_config('test.again', pg_temp.ai_bill('test.furra', 'LIBRARIA DUKAGJINI SH.P.K.', '811000777')::text, true);
select set_config('test.byname', pg_temp.ai_bill('test.furra', 'Rryma KESCO', null)::text, true);
select set_config('test.customer', pg_temp.ai_bill('test.furra', 'Hoteli', '811000002')::text, true);
-- The NUI of one partner and the exact name of another: the NUI decides.
select set_config('test.both', pg_temp.ai_bill('test.furra', 'Rryma KESCO', '811000002')::text, true);
select set_config('test.kept', pg_temp.ai_bill('test.furra', 'Dikush Tjetër', '811000999', '6c000000-0000-0000-0000-000000000001')::text, true);
select set_config('test.unnamed', pg_temp.ai_bill('test.furra', null, null)::text, true);
select set_config('test.badnui', pg_temp.ai_bill('test.furra', 'Kioska e Lagjes', '12345')::text, true);
select set_config('test.manual', pg_temp.ai_bill('test.furra', null, null, null, 'manual')::text, true);
select set_config('test.market_bill', pg_temp.ai_bill('test.market', 'Libraria Dukagjini', '811000777')::text, true);

select ok(has_column_privilege('ledger_owner', 'public.partners', 'name', 'insert')
  and not has_column_privilege('ledger_owner', 'public.partners', 'name', 'update')
  and has_column_privilege('ledger_owner', 'public.partners', 'kind', 'update')
  and not has_table_privilege('ledger_owner', 'public.partners', 'delete'),
  'The ledger may add a partner and widen its kind, nothing more');

set local role authenticated;
-- The owner approves only what the AI read, and B nothing of Furra
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.post_draft(current_setting('test.manual')::uuid)$$, 'P0001', 'KX006', 'The owner can''t post a manual draft: KX006');
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.post_draft(current_setting('test.new')::uuid)$$, 'P0001', 'KX006', 'B can''t approve A''s bill: KX006');

-- ---------------------------------------------------------------------------
-- A approves
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.post_draft(current_setting('test.new')::uuid)$$, 'A approves the bill of a supplier Furra doesn''t have yet');
select is((select name || '|' || nui || '|' || kind from public.partners
           where company_id = current_setting('test.furra')::uuid and nui = '811000777'),
  'Libraria Dukagjini|811000777|supplier', 'The supplier is created: trimmed name, the NUI without spaces, kind supplier');
select is(pg_temp.partners_of(current_setting('test.new')::uuid),
  'Libraria Dukagjini/811000777,Libraria Dukagjini/811000777,Libraria Dukagjini/811000777', 'Every line of the entry carries it');
select is((select (sum(l.credit) - sum(l.debit))::text from public.journal_lines l
           join public.accounts a on a.id = l.account_id and a.code = '4010'
           join public.partners p on p.id = l.partner_id and p.nui = '811000777'
           where l.company_id = current_setting('test.furra')::uuid), '118.00',
  'Shpenzimet''s partner balance shows 118.00 owed to that supplier');
select is((select count(*)::int from public.audit_log where action = 'add_partner' and entity_id =
           (select id from public.partners where company_id = current_setting('test.furra')::uuid and nui = '811000777')), 1,
  'The new supplier is in the audit log');

select lives_ok($$select public.post_draft(current_setting('test.again')::uuid)$$, 'A second bill of the same NUI, under another spelling');
select is((select count(*)::int from public.partners where company_id = current_setting('test.furra')::uuid and nui = '811000777')
          || ' ' || pg_temp.partners_of(current_setting('test.again')::uuid),
  '1 Libraria Dukagjini/811000777,Libraria Dukagjini/811000777,Libraria Dukagjini/811000777', 'The NUI finds the same supplier: no second one');
select lives_ok($$select public.post_draft(current_setting('test.byname')::uuid)$$, 'A bill that names Rryma KESCO without a NUI');
select is(pg_temp.partners_of(current_setting('test.byname')::uuid) || ' ' ||
          (select count(*)::int from public.partners where company_id = current_setting('test.furra')::uuid and name = 'Rryma KESCO'),
  'Rryma KESCO/-,Rryma KESCO/-,Rryma KESCO/- 1', 'The exact name finds the existing supplier');
select lives_ok($$select public.post_draft(current_setting('test.customer')::uuid)$$, 'A bill with the NUI of a customer');
select is((select kind from public.partners where id = '6c000000-0000-0000-0000-000000000002') || ' ' ||
          split_part(pg_temp.partners_of(current_setting('test.customer')::uuid), ',', 3),
  'both Hotel Bjeshka/811000002', 'The customer is found by NUI and becomes "both"');
select lives_ok($$select public.post_draft(current_setting('test.both')::uuid)$$, 'A bill with Hotel Bjeshka''s NUI under Rryma KESCO''s name');
select is(split_part(pg_temp.partners_of(current_setting('test.both')::uuid), ',', 3), 'Hotel Bjeshka/811000002',
  'The NUI comes first: the partner with that NUI, not the one with that name');
select lives_ok($$select public.post_draft(current_setting('test.kept')::uuid)$$, 'A bill whose payable line already has a partner');
select is(pg_temp.partners_of(current_setting('test.kept')::uuid) || ' ' ||
          (select count(*)::int from public.partners where nui = '811000999'),
  '-,-,Rryma KESCO/- 0', 'A partner already on a line is kept, and nothing is created');
select lives_ok($$select public.post_draft(current_setting('test.unnamed')::uuid)$$, 'A bill with no supplier name or NUI still posts');
select is(pg_temp.partners_of(current_setting('test.unnamed')::uuid), '-,-,-',
  'With no supplier it stays without a partner: that is the "Pa furnitor" row');
select lives_ok($$select public.post_draft(current_setting('test.manual')::uuid)$$, 'A manual draft posts as before');
select is(pg_temp.partners_of(current_setting('test.manual')::uuid), '-,-,-', 'and isn''t touched, though it has no partner either');
select lives_ok($$select public.post_draft(current_setting('test.badnui')::uuid)$$, 'A bill with a NUI that isn''t 9 digits');
select is((select coalesce(nui, 'pa NUI') from public.partners where company_id = current_setting('test.furra')::uuid and name = 'Kioska e Lagjes'),
  'pa NUI', 'The supplier is created by name, without the bad NUI');

-- ---------------------------------------------------------------------------
-- B's company keeps its own partners
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from public.partners where company_id = current_setting('test.furra')::uuid), 0, 'B reads none of Furra''s partners');
select lives_ok($$select public.post_draft(current_setting('test.market_bill')::uuid)$$, 'B approves a bill from the same supplier');
select is((select count(*)::int || ' ' || string_agg((p.company_id::text = current_setting('test.market'))::text, ',') from public.partners p
           join public.journal_lines l on l.partner_id = p.id
           join public.entry_drafts d on d.entry_id = l.entry_id and d.id = current_setting('test.market_bill')::uuid),
  '3 true,true,true', 'Market gets its own supplier: Furra''s partner with that NUI is never used');

select set_config('request.jwt.claims', '{"sub":"6a000000-0000-0000-0000-00000000000a"}', true);
select is(public.verify_chain(current_setting('test.furra')::uuid), null::bigint, 'The chain of Furra is whole');

select * from finish();
rollback;
