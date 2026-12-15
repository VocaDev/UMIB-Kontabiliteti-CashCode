-- Kontix #356: approving a supplier's bill saves what was confirmed for that supplier (account, category,
-- VAT code), once per supplier; a corrected draft replaces it. Read by the company and the worker, written
-- by nobody. The "never safe" rules still hold for a remembered supplier.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- Fixture, as the migration owner. A is admin of Furra, B is admin of Market.
insert into auth.users (id, email) values
  ('35600000-0000-0000-0000-00000000000a', 'a@rules356.test'),
  ('35600000-0000-0000-0000-00000000000b', 'b@rules356.test');
select set_config('request.jwt.claims', '{"sub":"35600000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market 356', null, null, true, null, extract(year from current_date)::int)::text, true);
select set_config('request.jwt.claims', '{"sub":"35600000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra 356', null, null, true, null, extract(year from current_date)::int)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.partners (id, company_id, name, nui, kind) values
  ('35600000-0000-0000-0000-0000000000c1', current_setting('test.furra')::uuid, 'KESCO', '811000356', 'supplier'),
  ('35600000-0000-0000-0000-0000000000c2', current_setting('test.furra')::uuid, 'Klienti', '811000357', 'customer');

create function pg_temp.cat(p_label text) returns uuid language sql as $$
  select id from public.categories where company_id = current_setting('test.furra')::uuid and label_sq = p_label;
$$;
-- The lines of a bill, as save_draft takes them: [account code, debit, credit, VAT code, role, partner].
create function pg_temp.lines(p jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
    'account_id', (select id from public.accounts where company_id = current_setting('test.furra')::uuid and code = x ->> 0),
    'debit', x ->> 1, 'credit', x ->> 2, 'vat_code_id', (select id from public.vat_codes where code = x ->> 3),
    'vat_role', x ->> 4, 'partner_id', x ->> 5) order by n)
  from jsonb_array_elements(p) with ordinality as t (x, n);
$$;
-- "Ndrysho" (an id) or a new manual draft (null), through save_draft.
create function pg_temp.save(p_id uuid, p_partner uuid, p_category uuid, p_lines jsonb) returns uuid language sql as $$
  select public.save_draft(jsonb_build_object('id', p_id, 'company_id', current_setting('test.furra'),
    'entry_date', current_date, 'description', 'Blerje', 'partner_id', p_partner, 'category_id', p_category,
    'lines', pg_temp.lines(p_lines)));
$$;
-- An AI bill of 118.00 as the worker writes it: the catch-all account 6840 at 18%.
create function pg_temp.ai_bill(p_partner uuid, p_name text default null, p_nui text default null) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.entry_drafts (company_id, source, status, entry_date, description, partner_id, category_id, grp, reason, ai_fields)
  values (current_setting('test.furra')::uuid, 'ai', 'draft', current_date, 'Fatura', p_partner, pg_temp.cat('Shpenzime të tjera'), 'safe', 'Arsye',
    jsonb_build_object('fields', jsonb_build_object('currency', 'EUR', 'total_gross', '118.00', 'supplier_name', p_name, 'supplier_nui', p_nui)))
  returning id into v_id;
  insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, vat_code_id, vat_role)
  select v_id, current_setting('test.furra')::uuid, n, (x ->> 'account_id')::uuid, (x ->> 'partner_id')::uuid,
         (x ->> 'debit')::numeric, (x ->> 'credit')::numeric, (x ->> 'vat_code_id')::uuid, x ->> 'vat_role'
  from jsonb_array_elements(pg_temp.lines(jsonb_build_array('["6840","100.00","0","in_18","base"]'::jsonb,
         '["4710","18.00","0","in_18","tax"]'::jsonb, jsonb_build_array('4010', '0', '118.00', null, null, p_partner)))) with ordinality as t (x, n);
  return v_id;
end;
$$;
-- Every rule the reader sees, as "partner account category vat".
create function pg_temp.rules() returns text language sql as $$
  select string_agg(concat_ws(' ', p.name, a.code, coalesce(c.label_sq, '-'), coalesce(v.code, '-')), '; ' order by p.name)
  from public.supplier_rules r join public.partners p on p.id = r.partner_id join public.accounts a on a.id = r.account_id
  left join public.categories c on c.id = r.category_id left join public.vat_codes v on v.id = r.vat_code_id;
$$;

select ok((select not bool_or(has_table_privilege(r, 'public.supplier_rules', 'insert, update, delete, truncate'))
           from unnest(array['anon', 'authenticated', 'service_role', 'kontix_worker', 'ledger_owner']) r),
  'No role has a write right on the rules');
select ok(not has_function_privilege('authenticated', 'public.remember_supplier()', 'execute')
  and not has_function_privilege('kontix_worker', 'public.remember_supplier()', 'execute'), 'Nobody can call the trigger function');

select set_config('test.first', pg_temp.ai_bill('35600000-0000-0000-0000-0000000000c1')::text, true);
select set_config('test.second', pg_temp.ai_bill('35600000-0000-0000-0000-0000000000c1')::text, true);
select set_config('test.rejected', pg_temp.ai_bill('35600000-0000-0000-0000-0000000000c1')::text, true);
select set_config('test.new', pg_temp.ai_bill(null, 'Agimi', '811000358')::text, true);
select set_config('test.unnamed', pg_temp.ai_bill(null)::text, true);

-- ---------------------------------------------------------------------------
-- A approves, corrects and rejects
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"35600000-0000-0000-0000-00000000000a"}', true);
select public.reject_draft(current_setting('test.rejected')::uuid);
select is(pg_temp.rules(), null, 'A rejected draft saves nothing');
select lives_ok($$select public.post_draft(current_setting('test.unnamed')::uuid)$$, 'A bill with no supplier still posts');
select is(pg_temp.rules(), null, 'and saves nothing');

select lives_ok($$select public.post_draft(current_setting('test.first')::uuid)$$, 'A approves the first bill of KESCO');
select is(pg_temp.rules(), 'KESCO 6840 Shpenzime të tjera in_18', 'Its account, category and VAT code are remembered');
select ok((select r.confirmed_by = '35600000-0000-0000-0000-00000000000a' and r.confirmed_at = d.posted_at
           from public.supplier_rules r, public.entry_drafts d where d.id = current_setting('test.first')::uuid), 'with who approved it and when');

-- "Ndrysho": the second bill is electricity at 8%. Saving alone changes nothing; the approval does.
select pg_temp.save(current_setting('test.second')::uuid, '35600000-0000-0000-0000-0000000000c1', pg_temp.cat('Rryma'),
  '[["6200","100.00","0","in_8","base"],["4710","8.00","0","in_8","tax"],["4010","0","108.00",null,null,"35600000-0000-0000-0000-0000000000c1"]]');
select is(pg_temp.rules(), 'KESCO 6840 Shpenzime të tjera in_18', 'A correction that isn''t approved yet changes nothing');
select lives_ok($$select public.post_draft(current_setting('test.second')::uuid)$$, 'A approves the corrected bill');
select is(pg_temp.rules(), 'KESCO 6200 Rryma in_8', 'The correction replaces the rule: still one row');

select throws_ok($$select public.post_draft(pg_temp.save(null, '35600000-0000-0000-0000-0000000000c1', null,
  '[["6600","50.00","0"],["4010","0","40.00"]]'))$$, 'P0001', 'KX001', 'A post that fails');
select is(pg_temp.rules(), 'KESCO 6200 Rryma in_8', 'leaves the rule as it was');

-- A payment, an advance and a customer aren't a purchase
select public.post_draft(pg_temp.save(null, '35600000-0000-0000-0000-0000000000c1', null, '[["4010","50.00","0"],["2610","0","50.00"]]'));
select public.post_draft(pg_temp.save(null, '35600000-0000-0000-0000-0000000000c1', null, '[["2440","50.00","0"],["2610","0","50.00"]]'));
select public.post_draft(pg_temp.save(null, '35600000-0000-0000-0000-0000000000c2', null, '[["6600","50.00","0"],["2610","0","50.00"]]'));
select is(pg_temp.rules(), 'KESCO 6200 Rryma in_8', 'A payment, an advance and a customer''s entry save no rule');

-- Several cost lines: 6600 has 60.00 in two lines, more than the 50.00 of 6400. Its category isn't Rryma.
select public.post_draft(pg_temp.save(null, '35600000-0000-0000-0000-0000000000c1', pg_temp.cat('Rryma'),
  '[["6400","50.00","0","in_18","base"],["6600","25.00","0","in_8","base"],["6600","35.00","0","in_18","base"],["4710","17.30","0","in_18","tax"],["2650","0","127.30"]]'));
select is(pg_temp.rules(), 'KESCO 6600 - in_18',
  'A split bill: the account with the largest sum, its largest line''s VAT code, and no category of another account');
-- Goods for resale are an asset account that a purchase category uses
select public.post_draft(pg_temp.save(null, '35600000-0000-0000-0000-0000000000c1', pg_temp.cat('Mallra për rishitje'), '[["2100","50.00","0"],["2650","0","50.00"]]'));
select is(pg_temp.rules(), 'KESCO 2100 Mallra për rishitje -', 'Goods count as a purchase; without a VAT code none is remembered');

select lives_ok($$select public.post_draft(current_setting('test.new')::uuid)$$, 'A approves the first bill of a supplier Furra doesn''t have yet');
select is(pg_temp.rules(), 'Agimi 6840 Shpenzime të tjera in_18; KESCO 2100 Mallra për rishitje -', 'The supplier post_draft creates is remembered at once');
select throws_ok($$update public.supplier_rules set vat_code_id = null$$, '42501', null, 'A can''t change a rule by hand');

select set_config('request.jwt.claims', '{"sub":"35600000-0000-0000-0000-00000000000b"}', true);
select is((select count(*)::int from public.supplier_rules), 0, 'B reads none of Furra''s rules');
reset role;

-- ---------------------------------------------------------------------------
-- The worker reads them and nothing more
-- ---------------------------------------------------------------------------
grant kontix_worker to current_user with set true;  -- rolled back with the test
grant usage on schema extensions to kontix_worker;
set local role kontix_worker;
select is((select count(*)::int from public.supplier_rules where company_id = current_setting('test.furra')::uuid), 2, 'The worker reads the rules');
select throws_ok($$insert into public.supplier_rules (company_id, partner_id, account_id, confirmed_by, confirmed_at)
  select company_id, partner_id, account_id, confirmed_by, confirmed_at from public.supplier_rules$$, '42501', null, 'It can''t add one');
select throws_ok($$update public.supplier_rules set vat_code_id = null$$, '42501', null, 'It can''t change one');
select throws_ok($$delete from public.supplier_rules$$, '42501', null, 'It can''t delete one');
reset role;

-- Agimi has a rule and 1 posted bill: "safe" from the worker is still stored as "decide".
select set_config('test.next', pg_temp.ai_bill((select id from public.partners
  where nui = '811000358' and company_id = current_setting('test.furra')::uuid))::text, true);
select is((select grp from public.entry_drafts where id = current_setting('test.next')::uuid), 'decide',
  'A remembered supplier doesn''t skip "never safe": its first 3 bills still need a person');

select * from finish();
rollback;
