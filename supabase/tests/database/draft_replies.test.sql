-- Kontix #214, part 2: "Jo" for the owner, and draft_check, the warnings and "Pse?" shown before "Po".
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- Fixture, as the migration owner. A is admin of Furra, O its owner (CEO); B is admin of Market.
insert into auth.users (id, email) values
  ('7a000000-0000-0000-0000-00000000000a', 'a@draft-replies.test'),
  ('7a000000-0000-0000-0000-00000000000b', 'b@draft-replies.test'),
  ('7a000000-0000-0000-0000-00000000000d', 'o@draft-replies.test');
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '7a000000-0000-0000-0000-00000000000d', 'owner');
insert into public.partners (id, company_id, name, nui, kind) values
  ('7c000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'Libraria Dukagjini', '811000777', 'supplier'),
  ('7c000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'Rryma KESCO', null, 'supplier');

-- A bill as the worker writes it: net on p_account, VAT at p_vat_code, the gross owed on 4010 (with
-- p_partner on that line when given), and the supplier, number and gross in ai_fields.
create function pg_temp.bill(p_company text, p_date date, p_net numeric, p_vat numeric, p_vat_code text,
                             p_partner uuid, p_name text, p_nui text, p_doc text,
                             p_category text default null, p_account text default '6600')
returns uuid language plpgsql as $$
declare
  v_id uuid;
  v_company uuid := current_setting(p_company)::uuid;
begin
  insert into public.entry_drafts (company_id, source, status, entry_date, description, reason, category_id, ai_fields)
  values (v_company, 'ai', 'draft', p_date, 'Fatura e lexuar nga AI', 'Furnitori i njohur, kategoria si herët e tjera',
          (select id from public.categories where company_id = v_company and label_sq = p_category),
          jsonb_build_object('fields', jsonb_strip_nulls(jsonb_build_object('supplier_name', p_name, 'supplier_nui', p_nui,
            'document_number', p_doc, 'total_gross', (p_net + p_vat)::numeric(18,2)::text)), 'confidence', '{}'::jsonb))
  returning id into v_id;
  insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, partner_id, debit, credit, vat_code_id, vat_role)
  select v_id, v_company, l.n, (select id from public.accounts where company_id = v_company and code = l.code), l.partner,
         l.debit, l.credit, (select id from public.vat_codes where code = l.vat), l.role
  from (values (1, p_account, null::uuid, p_net, 0::numeric, p_vat_code, 'base'),
               (2, '4710', null::uuid, p_vat, 0::numeric, p_vat_code, 'tax'),
               (3, '4010', p_partner, 0::numeric, p_net + p_vat, null, null)) as l (n, code, partner, debit, credit, vat, role);
  return v_id;
end;
$$;
create function pg_temp.codes(p_draft text) returns text language sql as $$
  select coalesce(string_agg(w ->> 'code', ',' order by w ->> 'code'), '-')
  from jsonb_array_elements(public.draft_check(current_setting(p_draft)::uuid) -> 'warnings') w;
$$;
grant execute on function pg_temp.codes(text) to authenticated;

-- Libraria's history: three bills, posted by A below.
select set_config('test.h1', pg_temp.bill('test.furra', '2026-10-01', 100, 18, 'in_18', '7c000000-0000-0000-0000-000000000001', 'Libraria Dukagjini', '811000777', 'F-1')::text, true);
select set_config('test.h2', pg_temp.bill('test.furra', '2026-10-05', 100, 18, 'in_18', '7c000000-0000-0000-0000-000000000001', 'Libraria Dukagjini', '811000777', 'F-2')::text, true);
select set_config('test.h3', pg_temp.bill('test.furra', '2026-10-08', 50, 9, 'in_18', '7c000000-0000-0000-0000-000000000001', 'Libraria Dukagjini', '811000777', 'F-3')::text, true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000a"}', true);
select public.post_draft(current_setting(v)::uuid) from unnest(array['test.h1', 'test.h2', 'test.h3']) v;
reset role;

-- The drafts waiting. Only the supplier's NUI (with a space) or name links them to the history.
select set_config('test.again', pg_temp.bill('test.furra', '2026-10-05', 100, 18, 'in_18', null, 'Libraria', '811 000 777', 'F-2')::text, true);
select set_config('test.next', pg_temp.bill('test.furra', '2026-10-20', 100, 18, 'in_18', null, 'Libraria', '811000777', 'F-9')::text, true);
select set_config('test.nonum', pg_temp.bill('test.furra', '2026-10-01', 100, 18, 'in_18', null, 'Libraria', '811000777', null)::text, true);
select set_config('test.big', pg_temp.bill('test.furra', '2026-10-21', 300, 54, 'in_18', null, 'Libraria', '811000777', 'F-10')::text, true);
select set_config('test.mid', pg_temp.bill('test.furra', '2026-10-22', 200, 36, 'in_18', null, 'Libraria', '811000777', 'F-11')::text, true);
select set_config('test.k1', pg_temp.bill('test.furra', '2026-10-12', 20, 3.6, 'in_18', null, 'Kioska e Lagjes', null, null)::text, true);
select set_config('test.k2', pg_temp.bill('test.furra', '2026-10-12', 20, 3.6, 'in_18', null, 'Kioska e Lagjes', null, null)::text, true);
select set_config('test.power_ok', pg_temp.bill('test.furra', '2026-10-15', 50, 4, 'in_8', '7c000000-0000-0000-0000-000000000002', null, null, 'R-1', 'Rryma', '6200')::text, true);
select set_config('test.power_18', pg_temp.bill('test.furra', '2026-10-16', 50, 9, 'in_18', '7c000000-0000-0000-0000-000000000002', null, null, 'R-2', 'Rryma', '6200')::text, true);
select set_config('test.fee', pg_temp.bill('test.furra', '2026-10-17', 10, 1.8, 'in_18', null, 'Banka', '811000555', 'B-1', 'Komisione bankare', '6810')::text, true);
select set_config('test.market_bill', pg_temp.bill('test.market', '2026-10-05', 100, 18, 'in_18', null, 'Libraria', '811000777', 'F-2')::text, true);

select is((select p.prosecdef from pg_proc p where p.oid = 'public.draft_check(uuid)'::regprocedure), false,
  'draft_check runs as the user, so row security decides what it reads');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000a"}', true);

-- ---- The supplier, "Pse?" ----
select is(public.draft_check(current_setting('test.again')::uuid) -> 'supplier' ->> 'name', 'Libraria Dukagjini',
  'The supplier is found by the NUI the AI read, spaces and all');
select is(public.draft_check(current_setting('test.again')::uuid) ->> 'total', '118.00', 'The total is the draft''s debits');
select is(public.draft_check(current_setting('test.again')::uuid) ->> 'reason', 'Furnitori i njohur, kategoria si herët e tjera',
  '"Pse?" gets the AI''s reason');
select is((select string_agg(x ->> 'total' || ' ' || (x ->> 'entry_date') || ' ' || (x ->> 'account_code'), ', ' order by n)
           from jsonb_array_elements(public.draft_check(current_setting('test.next')::uuid) -> 'last_entries') with ordinality y (x, n)),
  '59.00 2026-10-08 6600, 118.00 2026-10-05 6600, 118.00 2026-10-01 6600', 'and the supplier''s last 3 entries, newest first');

-- ---- Duplicate ----
select is(pg_temp.codes('test.again'), 'duplicate', 'The same bill uploaded again (number F-2): a duplicate warning');
select is((select array[w ->> 'entry_no', w ->> 'entry_date'] from jsonb_array_elements(public.draft_check(current_setting('test.again')::uuid) -> 'warnings') w),
  array[(select e.entry_no from public.entry_drafts d join public.journal_entries e on e.id = d.entry_id where d.id = current_setting('test.h2')::uuid), '2026-10-05'],
  'naming the entry it repeats');
select is(pg_temp.codes('test.next'), '-', 'The same supplier and total with another number is not a duplicate');
select is(pg_temp.codes('test.nonum'), 'duplicate', 'With no number, the same supplier, total and date is a duplicate');
select is(pg_temp.codes('test.k1') || ' / ' || pg_temp.codes('test.k2'), 'duplicate,no_nui / duplicate,no_nui',
  'Two drafts of the same new supplier waiting at once warn of each other, and of the missing NUI');

-- ---- The VAT rate against the category ----
select is(pg_temp.codes('test.power_ok'), 'no_nui', 'Electricity at 8% fits "Rryma" (only KESCO''s missing NUI warns)');
select is(pg_temp.codes('test.power_18'), 'no_nui,vat_rate', 'Electricity at 18% does not fit "Rryma"');
select is((select w - 'code' from jsonb_array_elements(public.draft_check(current_setting('test.power_18')::uuid) -> 'warnings') w where w ->> 'code' = 'vat_rate'),
  '{"category": "Rryma", "expected": "reduced", "found": ["standard"]}'::jsonb, 'with the category, the usual rate and the rate found');
select is(pg_temp.codes('test.fee') || ' ' || (select w -> 'expected' from jsonb_array_elements(public.draft_check(current_setting('test.fee')::uuid) -> 'warnings') w where w ->> 'code' = 'vat_rate')::text,
  'vat_rate null', 'VAT on a bank charge, a category with no VAT, warns too');
select is((select w ->> 'supplier' from jsonb_array_elements(public.draft_check(current_setting('test.power_ok')::uuid) -> 'warnings') w),
  'Rryma KESCO', 'The no-NUI warning names the supplier');

-- ---- Far above the usual ----
select is(pg_temp.codes('test.big'), 'unusual_amount', '354.00 against the usual 98.33 (3 entries) warns');
select is((select array[w ->> 'total', w ->> 'usual'] from jsonb_array_elements(public.draft_check(current_setting('test.big')::uuid) -> 'warnings') w),
  array['354.00', '98.33'], 'with the total and the usual amount');
select is(pg_temp.codes('test.mid'), '-', '236.00 is below 3 times the usual: no warning');

-- ---- Companies and roles ----
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000d"}', true);
select is(pg_temp.codes('test.again'), 'duplicate', 'The owner sees the same warnings');
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.draft_check(current_setting('test.again')::uuid)$$, 'P0001', 'KX006', 'B can''t check Furra''s draft: KX006');
select is(public.draft_check(current_setting('test.market_bill')::uuid) -> 'last_entries', '[]'::jsonb,
  'Market''s bill of the same NUI sees none of Furra''s entries');
select is(pg_temp.codes('test.market_bill'), '-', 'and no duplicate of them');
select throws_ok($$select public.reject_draft(current_setting('test.again')::uuid)$$, 'P0001', 'KX006', 'B can''t say "Jo" to Furra''s draft: KX006');

-- ---- "Jo" for the owner ----
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000d"}', true);
select lives_ok($$select public.reject_draft(current_setting('test.k2')::uuid)$$, 'The owner says "Jo"');
select is((select status from public.entry_drafts where id = current_setting('test.k2')::uuid), 'rejected', 'The draft is rejected');
select is((select count(*)::int from public.audit_log where action = 'reject' and entity_id = current_setting('test.k2')::uuid
             and user_id = '7a000000-0000-0000-0000-00000000000d'), 1, 'with the owner in the audit log');
select is(pg_temp.codes('test.k1'), 'no_nui', 'A rejected draft is no longer a duplicate of the other');
select throws_ok($$select public.reject_draft(current_setting('test.k2')::uuid)$$, 'P0001', 'KX010', 'A second "Jo": KX010');
select lives_ok($$select public.post_draft(current_setting('test.k1')::uuid)$$, 'The owner says "Po" to the other one (owner_drafts.test.sql)');

-- ---- A reversed entry no longer counts ----
select set_config('request.jwt.claims', '{"sub":"7a000000-0000-0000-0000-00000000000a"}', true);
select public.reverse_entry((select entry_id from public.entry_drafts where id = current_setting('test.h1')::uuid), '2026-10-25', 'Dyfish');
select is(pg_temp.codes('test.nonum'), '-', 'Once its entry is reversed (Storno), the bill of 1 Oct is no duplicate');

select * from finish();
rollback;
