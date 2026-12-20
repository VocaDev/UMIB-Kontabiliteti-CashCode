-- Kontix #214, part 2: the owner answers "Po" and saves "Ndrysho" for what the AI read, and nothing else.
-- The F1 flow: the owner approves a bill of a new supplier, the admin pays it, and 4010 of that supplier is 0.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Fixture, as the migration owner. A is admin of Furra, O its owner; B is admin of Market and P Market's owner.
insert into auth.users (id, email) values
  ('2f000000-0000-0000-0000-00000000000a', 'a@owner-drafts.test'),
  ('2f000000-0000-0000-0000-00000000000b', 'b@owner-drafts.test'),
  ('2f000000-0000-0000-0000-00000000000c', 'p@owner-drafts.test'),
  ('2f000000-0000-0000-0000-00000000000d', 'o@owner-drafts.test');
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.market', public.create_company('Market Fusha', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', '810000000', null, true, '330000000', 2026)::text, true);
select set_config('request.jwt.claims', '', true);
insert into public.company_members (company_id, user_id, role) values
  (current_setting('test.furra')::uuid, '2f000000-0000-0000-0000-00000000000d', 'owner'),
  (current_setting('test.market')::uuid, '2f000000-0000-0000-0000-00000000000c', 'owner');

-- The lines of a 118.00 bill (100.00 + 18.00 VAT, owed to the supplier), or of any other whole net amount.
-- As the migration owner, so another company's user sends them too.
create function pg_temp.lines(p_net numeric default 100, p_code text default '6600') returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_object('account_id', a.id, 'debit', l.debit::numeric(18,2)::text, 'credit', l.credit::numeric(18,2)::text,
    'vat_code_id', case when l.role is not null then (select id from public.vat_codes where code = 'in_18') end, 'vat_role', l.role) order by l.n)
  from (values (1, p_code, p_net, 0, 'base'), (2, '4710', p_net * 0.18, 0, 'tax'), (3, '4010', 0, p_net * 1.18, null)) as l (n, code, debit, credit, role)
  join public.accounts a on a.code = l.code and a.company_id = current_setting('test.furra')::uuid;
$$;
create function pg_temp.waiting(p_source text, p_name text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.entry_drafts (company_id, source, status, entry_date, description, ai_fields)
  values (current_setting('test.furra')::uuid, p_source, 'draft', '2026-10-12', 'Fatura ' || p_name,
          case when p_source = 'ai' then jsonb_build_object('fields', jsonb_build_object('supplier_name', p_name, 'total_gross', '118.00'),
            'confidence', '{}'::jsonb) end)
  returning id into v_id;
  insert into public.entry_draft_lines (draft_id, company_id, line_no, account_id, debit, credit, vat_code_id, vat_role)
  select v_id, current_setting('test.furra')::uuid, n, (l ->> 'account_id')::uuid, (l ->> 'debit')::numeric, (l ->> 'credit')::numeric,
         (l ->> 'vat_code_id')::uuid, l ->> 'vat_role'
  from jsonb_array_elements(pg_temp.lines()) with ordinality as e (l, n);
  return v_id;
end;
$$;
-- What save_draft gets: p_id null is a new draft.
create function pg_temp.change(p_id uuid, p_lines jsonb, p_source text default 'manual', p_company text default 'test.furra') returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'company_id', current_setting(p_company), 'source', p_source,
    'entry_date', '2026-10-13', 'description', 'E ndryshuar', 'lines', p_lines);
$$;
-- What is still owed to a supplier: credit minus debit of 4010 on its lines.
create function pg_temp.owed(p_name text) returns numeric language sql as $$
  select coalesce(sum(l.credit - l.debit), 0) from public.journal_lines l
  join public.accounts a on a.id = l.account_id and a.code = '4010' join public.partners p on p.id = l.partner_id
  where l.company_id = current_setting('test.furra')::uuid and p.name = p_name;
$$;
grant execute on function pg_temp.lines(numeric, text), pg_temp.change(uuid, jsonb, text, text), pg_temp.owed(text) to authenticated;

select set_config('test.bill', pg_temp.waiting('ai', 'Druri Plus')::text, true);
select set_config('test.wrong', pg_temp.waiting('ai', 'Libraria Dukagjini')::text, true);
select set_config('test.manual', pg_temp.waiting('manual', 'Me dorë')::text, true);
select set_config('test.opening', pg_temp.waiting('opening', 'Hapja')::text, true);
update public.entry_drafts set grp = 'safe', reason = 'Furnitor i njohur' where id = current_setting('test.bill')::uuid;

set local role authenticated;

-- ---- Another company ----
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000c"}', true);
select throws_ok($$select public.post_draft(current_setting('test.bill')::uuid)$$, 'P0001', 'KX006', 'Market''s owner can''t say "Po" to Furra''s bill: KX006');
select throws_ok($$select public.save_draft(pg_temp.change(current_setting('test.bill')::uuid, pg_temp.lines()))$$, 'P0001', 'KX006', 'nor change it: KX006');
select throws_ok($$select public.save_draft(pg_temp.change(current_setting('test.bill')::uuid, pg_temp.lines(), 'manual', 'test.market'))$$, 'P0001', 'KX006',
  'nor by naming Market as the company: KX006');
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.post_draft(current_setting('test.bill')::uuid)$$, 'P0001', 'KX006', 'Market''s admin can''t either: KX006');
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.post_draft(current_setting('test.bill')::uuid)$$, 'P0001', 'KX006', 'Nobody signed in: KX006');
select throws_ok($$select public.save_draft(pg_temp.change(current_setting('test.bill')::uuid, pg_temp.lines()))$$, 'P0001', 'KX006', 'and no change either: KX006');

-- ---- What the owner still can't do ----
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000d"}', true);
select throws_ok($$select public.post_draft(current_setting('test.manual')::uuid)$$, 'P0001', 'KX006', 'The owner can''t post a draft typed by hand: KX006');
select throws_ok($$select public.post_draft(current_setting('test.opening')::uuid)$$, 'P0001', 'KX006', 'nor the opening balances: KX006');
select throws_ok($$select public.save_draft(pg_temp.change(current_setting('test.manual')::uuid, pg_temp.lines()))$$, 'P0001', 'KX006', 'nor change a draft typed by hand: KX006');
select throws_ok($$select public.save_draft(pg_temp.change(null, pg_temp.lines()))$$, 'P0001', 'KX006', 'nor write a new draft: KX006');
select throws_ok($$select public.save_draft(pg_temp.change(null, pg_temp.lines(), 'ai'))$$, 'P0001', 'KX006', 'nor one that says it comes from the AI: KX006');
select throws_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-12', 'Pa draft', pg_temp.lines())$$, 'P0001', 'KX006', 'nor post without a draft: KX006');
select throws_ok($$select public.post_entry(current_setting('test.furra')::uuid, '2026-10-12', 'Si AI', pg_temp.lines(), 'ai')$$, 'P0001', 'KX006', 'nor with the source "ai": KX006');
select throws_ok($$select public.ledger_post_entry(current_setting('test.furra')::uuid, '2026-10-12', 'Drejt', pg_temp.lines(), 'ai')$$, '42501', null,
  'nor call the ledger''s own function, as no user can');
select is((select string_agg(code, ',') from public.approve_drafts(array[current_setting('test.bill')::uuid])), 'KX006', 'nor approve many at once, a safe one included: KX006');
select is((select count(*)::int from public.journal_entries where company_id = current_setting('test.furra')::uuid), 0, 'Nothing is in the books yet');

-- ---- "Po" ----
select lives_ok($$select public.post_draft(current_setting('test.bill')::uuid)$$, 'The owner says "Po" to a bill the AI read');
select is((select j.source || '|' || (j.posted_by = '2f000000-0000-0000-0000-00000000000d')::text || '|' || (d.posted_by = j.posted_by)::text
           from public.entry_drafts d join public.journal_entries j on j.id = d.entry_id where d.id = current_setting('test.bill')::uuid),
  'ai|true|true', 'The entry comes from the AI draft and carries the owner''s name');
select is((select count(*)::int from public.audit_log where action = 'post' and user_id = '2f000000-0000-0000-0000-00000000000d'), 1, 'and so does the audit log');
select is(pg_temp.owed('Druri Plus'), 118.00, '118.00 is owed to the supplier, created by the same "Po"');
select throws_ok($$select public.post_draft(current_setting('test.bill')::uuid)$$, 'P0001', 'KX010', 'A second "Po": KX010');
select throws_ok($$select public.save_draft(pg_temp.change(current_setting('test.bill')::uuid, pg_temp.lines()))$$, 'P0001', 'KX010', 'A posted draft can''t be changed: KX010');
select throws_ok($$select public.reverse_entry((select entry_id from public.entry_drafts where id = current_setting('test.bill')::uuid), '2026-10-20', 'Gabim')$$,
  'P0001', 'KX006', 'The owner can''t reverse it: KX006');
select throws_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, (select id from public.partners where name = 'Druri Plus'), 118.00, '2026-10-20', 'bank', '2f100000-0000-0000-0000-000000000001')$$,
  'P0001', 'KX006', 'nor pay it: KX006');

-- ---- "Paguaj" (the admin) ----
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000a"}', true);
select lives_ok($$select public.pay_supplier_balance(current_setting('test.furra')::uuid, (select id from public.partners where name = 'Druri Plus'), 118.00, '2026-10-20', 'bank', '2f100000-0000-0000-0000-000000000001')$$,
  'The admin pays the bill the owner approved');
select is(pg_temp.owed('Druri Plus'), 0.00, '4010 of that supplier is 0');

-- ---- "Ndrysho" ----
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000d"}', true);
select is((select public.save_draft(pg_temp.change(current_setting('test.wrong')::uuid, pg_temp.lines(50, '6300')))), current_setting('test.wrong')::uuid,
  'The owner changes the other bill: another account, 59.00');
select is((select source || '|' || changed || '|' || status || '|' || entry_date from public.entry_drafts where id = current_setting('test.wrong')::uuid),
  'ai|true|draft|2026-10-13', 'It is still the AI''s draft, marked as changed, and waits');
select throws_ok($$select public.save_draft(pg_temp.change(current_setting('test.wrong')::uuid, pg_temp.lines(-5)))$$, 'P0001', 'KX007', 'A minus amount: KX007');
select lives_ok($$select public.post_draft(current_setting('test.wrong')::uuid)$$, 'and then says "Po"');
select is((select string_agg(a.code || ' ' || l.debit || ' ' || l.credit, ', ' order by l.line_no)
           from public.entry_drafts d join public.journal_lines l on l.entry_id = d.entry_id join public.accounts a on a.id = l.account_id
           where d.id = current_setting('test.wrong')::uuid),
  '6300 50.00 0.00, 4710 9.00 0.00, 4010 0.00 59.00', 'The changed lines are in the books');
select is(pg_temp.owed('Libraria Dukagjini'), 59.00, 'and the supplier is still the one the AI read');
select is((select count(*)::int from public.entry_drafts where id in (current_setting('test.manual')::uuid, current_setting('test.opening')::uuid)
             and status = 'draft' and description like 'Fatura%'), 2, 'The drafts that aren''t the AI''s are as they were');
-- ---- A changed "safe" draft goes to "decide" ----
-- Druri Plus gets two more posted bills, three with the first. The new bill keeps the supplier, is dated
-- today, in euro and under the limit, so nothing but the change can take "safe" away from it.
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000a"}', true);
reset role;
select set_config('test.again1', pg_temp.waiting('ai', 'Druri Plus')::text, true);
select set_config('test.again2', pg_temp.waiting('ai', 'Druri Plus')::text, true);
select set_config('test.safe', pg_temp.waiting('ai', 'Druri Plus')::text, true);
select set_config('test.druri', (select id::text from public.partners where company_id = current_setting('test.furra')::uuid and name = 'Druri Plus'), true);
set local role authenticated;
select public.post_draft(current_setting('test.again1')::uuid);
select public.post_draft(current_setting('test.again2')::uuid);
reset role;
update public.entry_drafts
set grp = 'safe', reason = 'Furnitor i njohur', entry_date = current_date, partner_id = current_setting('test.druri')::uuid,
    ai_fields = jsonb_set(ai_fields, '{fields,currency}', '"EUR"')
where id = current_setting('test.safe')::uuid;
select is((select grp from public.entry_drafts where id = current_setting('test.safe')::uuid), 'safe',
  'A bill of a known supplier, today, in euro and under the limit is safe');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000d"}', true);
select lives_ok(format('select public.save_draft(%L::jsonb)', jsonb_build_object('id', current_setting('test.safe'),
    'company_id', current_setting('test.furra'), 'source', 'ai', 'entry_date', current_date, 'description', 'E ndryshuar',
    'partner_id', current_setting('test.druri'), 'lines', pg_temp.lines(150, '6300'))),
  'The owner changes it to 177.00 and another account, with the same supplier');
select is((select grp || '|' || (partner_id = current_setting('test.druri')::uuid)::text from public.entry_drafts where id = current_setting('test.safe')::uuid),
  'decide|true', 'It is no longer safe, and the supplier stays');
select set_config('request.jwt.claims', '{"sub":"2f000000-0000-0000-0000-00000000000a"}', true);
select is((select string_agg(code, ',') from public.approve_drafts(array[current_setting('test.safe')::uuid])), 'KX014',
  'so the admin can''t approve it together with others: KX014');
select is((select status from public.entry_drafts where id = current_setting('test.safe')::uuid), 'draft', 'and it still waits for its own "Po"');

select is((select public.verify_chain(current_setting('test.furra')::uuid)), null, 'The books verify');

select * from finish();
rollback;
