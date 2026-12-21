-- Kontix #385: VAT without a VAT code never stays out of the return unseen. A new entry like that is refused
-- (KX031), a code that doesn't fit is refused too (KX032), paying and settling VAT needs no code, and an entry
-- posted before the rule blocks the filing and is named with its number.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (id, email) values ('38500000-0000-0000-0000-000000000001', 'a@code.test');
select set_config('request.jwt.claims', '{"sub":"38500000-0000-0000-0000-000000000001"}', true);
select set_config('test.vat', public.create_company('Me TVSH', null, null, true, null, 2025)::text, true);
select set_config('test.novat', public.create_company('Pa TVSH', null, null, false, null, 2025)::text, true);
insert into public.partners (id, company_id, name, nui, kind) values
  ('38500000-0000-0000-0000-0000000000f1', current_setting('test.vat')::uuid, 'Furnitori', '811000001', 'supplier');

create function pg_temp.month_id(p_month int) returns uuid language sql as $$
  select p.id from public.periods p where p.company_id = current_setting('test.vat')::uuid and p.year = 2025 and p.month = p_month;
$$;
-- 'account debit credit code role', '-' for nothing; purchases name the supplier
create function pg_temp.lines(p_company text, p_lines text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'account_id', (select a.id from public.accounts a where a.company_id = current_setting(p_company)::uuid and a.code = x.c[1]),
    'debit', nullif(x.c[2], '-'), 'credit', nullif(x.c[3], '-'),
    'vat_code_id', (select v.id from public.vat_codes v where v.code = x.c[4]), 'vat_role', nullif(x.c[5], '-'),
    'partner_id', case when x.c[4] like 'in%' then '38500000-0000-0000-0000-0000000000f1' end)) order by x.n)
  from (select string_to_array(l, ' ') as c, n from unnest(p_lines) with ordinality u (l, n)) x;
$$;
create function pg_temp.post(p_date date, variadic p_lines text[]) returns uuid language sql as $$
  select public.post_entry(current_setting('test.vat')::uuid, p_date, 'Test', pg_temp.lines('test.vat', p_lines));
$$;
grant execute on function pg_temp.month_id(int), pg_temp.lines(text, text[]), pg_temp.post(date, text[]) to authenticated;

select ok(not has_function_privilege('authenticated', 'public.entry_vat_problem(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.vat_entries_without_code(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.reject_vat_without_code()', 'execute')
  and not has_function_privilege('service_role', 'public.entry_vat_problem(uuid)', 'execute'), 'Nobody calls the internal functions');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- The example of the issue: 1,180.55 = 1,000.47 + 180.08 (1,000.47 x 18% = 180.0846)
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.post('2025-10-05', '2650 1180.55 - - -', '7010 - 1000.47 - -', '4720 - 180.08 - -')$$,
  'P0001', 'KX031', 'The sale of the issue, without a VAT code: KX031');
select lives_ok($$select pg_temp.post('2025-10-05', '2650 1180.55 - - -', '7010 - 1000.47 out_18 base', '4720 - 180.08 out_18 tax')$$,
  'The same sale with its VAT code posts');
select is((select b.c12 || '/' || b.k1 || '/' || b.c30 from public.vat_sales_book b where b.company_id = current_setting('test.vat')::uuid),
  '1000.47/180.08/180.08', 'and is in the sales book: 1,000.47 in box 12, 180.08 in box 30');
select is(public.vat_return_preview(pg_temp.month_id(10)) ->> 'to_pay', '180.08', 'and 180.08 is to pay');

-- ---------------------------------------------------------------------------
-- What is refused without a code
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.post('2025-10-06', '6600 100 - - -', '4710 18 - - -', '2650 - 118 - -')$$, 'P0001', 'KX031', 'A purchase without a code');
select throws_ok($$select pg_temp.post('2025-10-06', '7010 100 - - -', '4720 18 - - -', '2650 - 118 - -')$$, 'P0001', 'KX031',
  'A sale given back: it debits 4720 like a payment, but it has an income line');
select throws_ok($$select pg_temp.post('2025-10-06', '4010 118 - - -', '2100 - 100 - -', '4710 - 18 - -')$$, 'P0001', 'KX031',
  'Goods sent back to a supplier: it credits 4710 like a refund, but it has stock and supplier lines');
select throws_ok($$select pg_temp.post('2025-10-06', '2650 18 - - -', '4720 - 18 - -')$$, 'P0001', 'KX031', 'Only the VAT of a sale: money in against 4720');
select throws_ok($$select pg_temp.post('2025-10-06', '4710 18 - - -', '2610 - 18 - -')$$, 'P0001', 'KX031', 'Only the VAT of a purchase: 4710 against the bank');
select throws_ok($$select pg_temp.post('2025-10-06', '4720 80 - - -', '6810 0.50 - - -', '2610 - 80.50 - -')$$, 'P0001', 'KX031',
  'A VAT payment with a bank fee in it: the fee is its own entry');
select throws_ok($$select pg_temp.post('2025-10-06', '6600 100 - in_18 base', '4710 18 - in_18 tax', '4710 5 - - -', '2650 - 123 - -')$$,
  'P0001', 'KX031', 'One VAT line with a code doesn''t cover another without one');

-- ---------------------------------------------------------------------------
-- A code that doesn't fit the account, or has no taxable amount
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.post('2025-10-07', '2650 118 - - -', '7010 - 100 in_18 base', '4720 - 18 in_18 tax')$$, 'P0001', 'KX032', 'A purchase code on the sales VAT account');
select throws_ok($$select pg_temp.post('2025-10-07', '6600 100 - out_18 base', '4710 18 - out_18 tax', '2650 - 118 - -')$$, 'P0001', 'KX032', 'A sales code on the purchase VAT account');
select throws_ok($$select pg_temp.post('2025-10-07', '2650 118 - - -', '7010 - 100 - -', '4720 - 18 out_18 tax')$$, 'P0001', 'KX032', 'VAT without its taxable amount');
select throws_ok($$select pg_temp.post('2025-10-07', '2650 118 - - -', '7010 - 100 - -', '4720 - 18 out_18 base')$$, 'P0001', 'KX032', 'The VAT line written as a taxable amount');
select throws_ok($$select pg_temp.post('2025-10-07', '6600 100 - in_no_credit base', '4710 18 - in_no_credit tax', '2650 - 118 - -')$$, 'P0001', 'KX032',
  'VAT that can''t be deducted doesn''t belong on the deductible VAT account');

-- ---------------------------------------------------------------------------
-- Paying and settling VAT, and the other entries without a code
-- ---------------------------------------------------------------------------
select lives_ok($$select pg_temp.post('2025-11-20', '4720 180.08 - - -', '2610 - 180.08 - -')$$, 'VAT paid to ATK from the bank');
select lives_ok($$select pg_temp.post('2025-11-20', '4720 180.08 - - -', '4710 - 100 - -', '2620 - 80.08 - -')$$, 'Settled against the deductible VAT, the rest paid from another bank');
select lives_ok($$select pg_temp.post('2025-11-20', '4720 50 - - -', '4710 - 50 - -')$$, 'Only settled');
select lives_ok($$select pg_temp.post('2025-11-21', '2610 60 - - -', '4710 - 60 - -')$$, 'A VAT refund from ATK');
select lives_ok($$select public.post_entry(current_setting('test.vat')::uuid, '2025-01-01', 'Hapja',
  pg_temp.lines('test.vat', array['4710 30 - - -', '3010 - 30 - -']), 'opening')$$, 'Opening balances carry VAT from before Kontix');
select lives_ok($$select public.post_entry(current_setting('test.novat')::uuid, '2025-10-06', 'Pa TVSH',
  pg_temp.lines('test.novat', array['2650 118 - - -', '7010 - 100 - -', '4720 - 18 - -']))$$, 'A company without VAT has no VAT books, so nothing is asked');
select is(public.vat_return_preview(pg_temp.month_id(11)) -> 'problems', '[]'::jsonb, 'Payments and settlements aren''t listed before filing');
select is((public.period_checklist(pg_temp.month_id(11)) ->> 'vat_required')::boolean, false, 'and a month with only those needs no return');

-- ---------------------------------------------------------------------------
-- An entry from before the rule: written here with the check off, as the old one was
-- ---------------------------------------------------------------------------
reset role;
alter table public.journal_lines disable trigger journal_lines_vat_code;
select set_config('test.old', pg_temp.post('2025-09-10', '2650 118 - - -', '7010 - 100 - -', '4720 - 18 - -')::text, true);
select set_config('test.old_no', (select entry_no from public.journal_entries where id = current_setting('test.old')::uuid), true);
alter table public.journal_lines enable trigger journal_lines_vat_code;
set local role authenticated;
select is((select string_agg((x ->> 'problem') || '/' || (x ->> 'document_no') || '/' || (x ->> 'entry_date') || '/' || (x ->> 'entry_id'), ',')
           from jsonb_array_elements(public.vat_return_preview(pg_temp.month_id(9)) -> 'problems') x),
  'missing_vat_code/' || current_setting('test.old_no') || '/2025-09-10/' || current_setting('test.old'), 'An old entry without a code is named');
select is((public.vat_return_preview(pg_temp.month_id(9)) ->> 'ready')::boolean, false, 'The month isn''t ready');
select throws_ok($$select public.file_vat_return(pg_temp.month_id(9), 'EDI-9')$$, 'P0001', 'KX009', 'and can''t be declared: KX009');
select is((select (c ->> 'vat_required') || '/' || (c ->> 'ready') from public.period_checklist(pg_temp.month_id(9)) c), 'true/false',
  'nor sealed: it needs its VAT return, although no line has a code');
select lives_ok($$select public.reverse_entry(current_setting('test.old')::uuid, '2025-09-10', 'Pa kod të TVSH-së')$$, 'Its Storno posts, without a code too');
select is(public.vat_return_preview(pg_temp.month_id(9)) -> 'problems', '[]'::jsonb, 'After the Storno the month has no problem');
select lives_ok($$select pg_temp.post('2025-09-10', '2650 118 - - -', '7010 - 100 out_18 base', '4720 - 18 out_18 tax')$$, 'The entry again, with its code');
select is((select (f ->> 'vat_due') || '/' || (f ->> 'to_pay') from public.file_vat_return(pg_temp.month_id(9), 'EDI-9') f), '18.00/18.00',
  'and September is declared with its 18.00');

-- ---------------------------------------------------------------------------
-- Drafts and the bank go through the same door
-- ---------------------------------------------------------------------------
select set_config('test.draft', public.save_draft(jsonb_build_object('company_id', current_setting('test.vat'), 'entry_date', '2025-10-08',
  'description', 'Regjistrim i ri', 'source', 'manual',
  'lines', pg_temp.lines('test.vat', array['2650 118 - - -', '7010 - 100 - -', '4720 - 18 - -'])))::text, true);
select throws_ok($$select public.post_draft(current_setting('test.draft')::uuid)$$, 'P0001', 'KX031', 'post_draft refuses it too');
select is((select d.status from public.entry_drafts d where d.id = current_setting('test.draft')::uuid), 'draft', 'and the draft stays as it was');
select is((select count(*)::int from public.journal_entries e where e.company_id = current_setting('test.vat')::uuid
           and e.entry_date between '2025-10-06' and '2025-10-08'), 0, 'Nothing of what was refused is in the books');
select is(public.verify_chain(current_setting('test.vat')::uuid), null::bigint, 'The chain is whole');

select * from finish();
rollback;
