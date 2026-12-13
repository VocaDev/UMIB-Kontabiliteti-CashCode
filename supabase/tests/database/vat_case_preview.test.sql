-- Kontix #217, part 1: vat_case_preview shows the entry of a VAT special case and posts nothing. Every check
-- of vat_case_build is here; posting is in post_vat_case.test.sql.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- Fixture. A is admin of Furra (VAT-registered) and of Market (not VAT-registered), O the owner of
-- Furra, B admin of Drini. create_company makes the chart, the posting accounts and the 2026 months.
-- September is sealed, November's VAT return is filed.
insert into auth.users (id, email) values
  ('9c000000-0000-0000-0000-00000000000a', 'a@test.kontix'),
  ('9c000000-0000-0000-0000-00000000000b', 'b@test.kontix'),
  ('9c000000-0000-0000-0000-00000000000c', 'o@test.kontix');

select set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-00000000000a"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-00000000000b"}', true);
select set_config('test.drini', public.create_company('Drini Trade', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '9c000000-0000-0000-0000-00000000000c', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;
insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, boxes)
select current_setting('test.furra')::uuid, p.id, 'EDI-2026-11', 0, 0, 0, '{}'
from public.periods p where p.company_id = current_setting('test.furra')::uuid and p.year = 2026 and p.month = 11;

create function pg_temp.acct(p_company text, p_code text) returns uuid language sql as $$
  select id from public.accounts where company_id = current_setting(p_company)::uuid and code = p_code;
$$;
-- The arguments in the function's order, with accounts by code.
create function pg_temp.preview(p_company text, p_code text, p_date date, p_amount text, p_account text,
                                p_counter text, p_paid text default null, p_nui text default null,
                                p_reason text default null, p_doc text default 'DOC-1', p_partner text default 'Partner')
returns jsonb language sql as $$
  select public.vat_case_preview(current_setting(p_company)::uuid, p_code, p_date, p_doc, p_partner, p_nui, p_reason,
    p_amount, pg_temp.acct(p_company, p_account), pg_temp.acct(p_company, p_counter), pg_temp.acct(p_company, p_paid));
$$;
-- A preview's lines as "code debit/credit role", in order.
create function pg_temp.lines(p_preview jsonb) returns text[] language sql as $$
  select array_agg((l ->> 'code') || ' ' || (l ->> 'debit') || '/' || (l ->> 'credit') || ' ' || coalesce(l ->> 'vat_role', '-')
                   order by o)
  from jsonb_array_elements(p_preview -> 'lines') with ordinality as x(l, o);
$$;
grant execute on function pg_temp.acct(text, text), pg_temp.lines(jsonb) to authenticated;
grant execute on function pg_temp.preview(text, text, date, text, text, text, text, text, text, text, text) to authenticated;

-- Drini's account, read before RLS hides it from A.
select set_config('test.drini6830', pg_temp.acct('test.drini', '6830')::text, true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-00000000000a"}', true);

-- ---- The three cases ----
select is((select array[p ->> 'kind', p ->> 'rate', p ->> 'base', p ->> 'vat', p ->> 'atk_box', p ->> 'description']
           from pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020',
                                p_doc => 'FB-2026-10', p_partner => 'Meta Platforms Ireland') p),
  array['reverse_charge', '18.00', '1000.00', '180.00', 'LSH 28, LB 65', 'Shërbim nga jashtë · Meta Platforms Ireland · FB-2026-10'],
  'A service bought abroad: 18% of 1,000.00 is 180.00, in sales book 28 and purchase book 65');
select is(pg_temp.lines(pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020')),
  array['6830 1000.00/0.00 base', '4020 0.00/1000.00 -', '4710 180.00/0.00 tax', '4720 0.00/180.00 tax'],
  'Its entry: the service and the supplier, the VAT deductible and due');
select is((pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020') -> 'lines' -> 0)
          ->> 'name_sq', 'Reklamimi (përfshirë reklamat online)', 'with each account''s name');
select is(pg_temp.lines(pg_temp.preview('test.furra', 'in_import_18', '2026-10-20', '1850.00', '2100', '4020', '2610')),
  array['2100 1850.00/0.00 base', '4020 0.00/1850.00 -', '4710 333.00/0.00 tax', '2610 0.00/333.00 -'],
  'An import: the goods and the supplier; the import VAT 333.00 deductible, paid from the bank');
select is((select array[p ->> 'vat', p ->> 'atk_box'] from pg_temp.preview('test.furra', 'in_import_8', '2026-10-20', '100.00',
           '2100', '4020', '2650') p), array['8.00', 'LB 37'], 'At the reduced rate: 8% of 100.00 is 8.00, column 37');
select is((select array[p ->> 'vat', p ->> 'atk_box'] || pg_temp.lines(p)
           from pg_temp.preview('test.furra', 'out_export', '2026-10-25', '500.00', '7010', '2420', p_reason => 'Eksport') p),
  array['0.00', 'LSH 11', '2420 500.00/0.00 -', '7010 0.00/500.00 base'], 'An export: the customer and the sale, no VAT line');
select is((select array[p ->> 'partner_nui', p ->> 'reason', p ->> 'atk_box']
           from pg_temp.preview('test.furra', 'out_exempt', '2026-10-26', '300.00', '7020', '2650', null, ' 811234567 ',
                                ' Shërbim i liruar ') p),
  array['811234567', 'Shërbim i liruar', 'LSH 9'], 'An exempt sale keeps the buyer''s NUI and the reason');
select is((select count(*)::int from public.journal_entries), 0, 'A preview posts nothing');

-- ---- What Kontix can't decide, and wrong details ----
select throws_ok($$select pg_temp.preview('test.furra', 'out_exempt', '2026-10-26', '300.00', '7020', '2650')$$,
  'P0001', 'KX021', 'A sale without VAT needs its reason: KX021');
select throws_ok($$select pg_temp.preview('test.market', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020')$$,
  'P0001', 'KX020', 'A company that isn''t VAT-registered: ask the accountant, KX020');
select throws_ok($$select pg_temp.preview('test.furra', 'in_18', '2026-10-15', '1000.00', '6830', '4020')$$,
  'P0001', 'KX021', 'A domestic code isn''t a special case: KX021');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020',
  p_nui => '811234567')$$, 'P0001', 'KX021', 'A purchase from abroad has no Kosovo NUI: KX021');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020',
  p_doc => ' ')$$, 'P0001', 'KX021', 'A document number is needed: KX021');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1e3', '6830', '4020')$$,
  'P0001', 'KX007', 'An amount like 1e3 is refused: KX007');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', 'abc', '6830', '4020')$$,
  'P0001', 'KX007', 'and one that isn''t a number');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '0.00', '6830', '4020')$$,
  'P0001', 'KX007', 'and a zero amount');
select throws_ok($$select pg_temp.preview('test.furra', 'out_export', '2026-10-25', '0.00', '7010', '2420', p_reason => 'x')$$,
  'P0001', 'KX007', 'also on a sale without VAT');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '0.02', '6830', '4020')$$,
  'P0001', 'KX007', 'and one whose VAT rounds to 0.00');

-- ---- Accounts ----
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '7010', '4020')$$,
  'P0001', 'KX003', 'A purchase on a revenue account: KX003');
select throws_ok($$select pg_temp.preview('test.furra', 'out_export', '2026-10-15', '500.00', '6830', '2420', p_reason => 'x')$$,
  'P0001', 'KX003', 'a sale on an expense account');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4710')$$,
  'P0001', 'KX003', 'a VAT account as the supplier');
select throws_ok($$select pg_temp.preview('test.furra', 'in_import_18', '2026-10-20', '1850.00', '2100', '4020')$$,
  'P0001', 'KX003', 'an import without the account the VAT was paid from');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020', '2610')$$,
  'P0001', 'KX003', 'a service with one');
select throws_ok($$select public.vat_case_preview(current_setting('test.furra')::uuid, 'rc_services_abroad', '2026-10-15',
  'D', 'P', null, null, '1000.00', current_setting('test.drini6830')::uuid, pg_temp.acct('test.furra', '4020'))$$,
  'P0001', 'KX003', 'and another company''s account');

-- ---- Months ----
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-09-15', '1000.00', '6830', '4020')$$,
  'P0001', 'KX004', 'A sealed month: KX004');
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2025-06-15', '1000.00', '6830', '4020')$$,
  'P0001', 'KX005', 'a date with no month: KX005');
select throws_ok($$select pg_temp.preview('test.furra', 'out_export', '2026-11-15', '500.00', '7010', '2420', p_reason => 'x')$$,
  'P0001', 'KX013', 'a month whose VAT is filed, even for a sale without VAT: KX013');

-- ---- Roles and companies ----
select set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-00000000000c"}', true);
select throws_ok($$select pg_temp.preview('test.furra', 'rc_services_abroad', '2026-10-15', '1000.00', '6830', '4020')$$,
  'P0001', 'KX006', 'The owner can''t preview a case: KX006');
select set_config('request.jwt.claims', '{"sub":"9c000000-0000-0000-0000-00000000000b"}', true);
select throws_ok($$select public.vat_case_preview(current_setting('test.furra')::uuid, 'rc_services_abroad', '2026-10-15',
  'D', 'P', null, null, '1000.00', current_setting('test.drini6830')::uuid, current_setting('test.drini6830')::uuid)$$,
  'P0001', 'KX006', 'nor can B, for Furra');
select throws_ok($$select public.vat_case_build(current_setting('test.drini')::uuid, 'rc_services_abroad', '2026-10-15',
  'D', 'P', null, null, '1000.00', pg_temp.acct('test.drini', '6830'), pg_temp.acct('test.drini', '4020'), null)$$,
  '42501', null, 'Nobody calls vat_case_build directly');

select * from finish();
rollback;
