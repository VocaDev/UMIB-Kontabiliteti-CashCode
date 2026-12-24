-- Kontix #216, part 1: book_z_report books one day's Z report through ledger_post_entry.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- Fixture. A is admin of Furra (VAT-registered) and of Market (not VAT-registered), O the owner of
-- Furra, B admin of Drini. create_company makes the chart, the posting accounts and the 2026 months.
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.kontix'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.kontix'),
  ('33333333-3333-3333-3333-333333333333', 'o@test.kontix');

select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select set_config('test.furra', public.create_company('Furra Dardania', null, null, true, null, 2026)::text, true);
select set_config('test.market', public.create_company('Market Fusha', null, null, false, null, 2026)::text, true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select set_config('test.drini', public.create_company('Drini Trade', null, null, true, null, 2026)::text, true);
select set_config('request.jwt.claims', '', true);

insert into public.company_members (company_id, user_id, role)
values (current_setting('test.furra')::uuid, '33333333-3333-3333-3333-333333333333', 'owner');
update public.periods set status = 'sealed', sealed_at = now(), seal_reason = 'TVSH u dorëzua'
where company_id = current_setting('test.furra')::uuid and year = 2026 and month = 9;

create function pg_temp.acct(p_company text, p_code text) returns uuid language sql as $$
  select id from public.accounts where company_id = current_setting(p_company)::uuid and code = p_code;
$$;
grant execute on function pg_temp.acct(text, text) to authenticated;

-- The day of 15 Oct: 118.00 at 18% and 18.00 at 8%, paid 100.00 in cash and 36.00 by card.
create function pg_temp.sales(p_18 text default '118.00', p_8 text default '18.00') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('rate_code', 'standard', 'gross', p_18),
                           jsonb_build_object('rate_code', 'reduced', 'gross', p_8));
$$;
grant execute on function pg_temp.sales(text, text) to authenticated;

create temp table ids (name text primary key, id uuid);
grant select, insert on ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);

-- ---- Booking a day ----
select lives_ok($$insert into ids select 'oct15', public.book_z_report(current_setting('test.furra')::uuid, '2026-10-15',
  '100.00', '36.00', pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'The admin books the Z report of 15 Oct');
insert into ids select 'entry', entry_id from public.z_reports where id = (select id from ids where name = 'oct15');

select is((select array[source, description] from public.journal_entries where id = (select id from ids where name = 'entry')),
  array['z_report', 'Raporti Z · 15.10.2026'], 'One entry, with source z_report and the day in its description');
select is((select array[sum(debit)::text, sum(credit)::text] from public.journal_lines where entry_id = (select id from ids where name = 'entry')),
  array['136.00', '136.00'], 'The entry balances: 136.00 = 136.00');
select is((select array_agg(a.code || ' ' || l.debit::text || '/' || l.credit::text || ' ' || coalesce(c.code, '-') || ' ' || coalesce(l.vat_role, '-')
                            order by a.code, l.credit)
           from public.journal_lines l join public.accounts a on a.id = l.account_id
           left join public.vat_codes c on c.id = l.vat_code_id
           where l.entry_id = (select id from ids where name = 'entry')),
  array['2610 36.00/0.00 - -', '2650 100.00/0.00 - -', '4720 0.00/1.33 out_8 tax', '4720 0.00/18.00 out_18 tax',
        '7010 0.00/16.67 out_8 base', '7010 0.00/100.00 out_18 base'],
  'Cash and card debited; the net and the VAT per rate credited (18.00 × 8 / 108 = 1.33)');
select is((select array[cash::text, card::text, net_total::text, vat_total::text] from public.z_reports where id = (select id from ids where name = 'oct15')),
  array['100.00', '36.00', '116.67', '19.33'], 'The Z report row keeps the totals');
select is((select array[partner_nui, c12::text, c14::text, k1::text] from public.vat_sales_book
           where entry_id = (select id from ids where name = 'entry')),
  array['1', '100.00', '16.67', '18.00'], 'In the sales book the day is daily turnover: "1", with the net in columns 12 and 14');

-- ---- What is refused ----
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-15', '100.00', '36.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX010', 'The same day twice: KX010');
select is((select count(*)::int from public.journal_entries where source = 'z_report'), 1, 'and no second entry');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '30.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX001', 'Cash and card that are not the sales total: KX001');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-09-30', '100.00', '36.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX004', 'A day in a sealed month: KX004');
select is((select count(*)::int from public.z_reports), 1, 'A refused day leaves no Z report row');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.001', '36.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX007', 'Three decimals: KX007');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  jsonb_build_array(jsonb_build_object('rate_code', 'standard', 'gross', 118.00), jsonb_build_object('rate_code', 'reduced', 'gross', '18.00')),
  pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX007', 'A gross sent as a JSON number, not text: KX007');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  pg_temp.sales() || jsonb_build_array(jsonb_build_object('rate_code', 'standard', 'gross', '1.00')),
  pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX007', 'The same rate twice: KX007');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  '[]'::jsonb, pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX007', 'No sales: KX007');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '136.00', '0.00',
  jsonb_build_array(jsonb_build_object('rate_code', null, 'gross', '136.00')), pg_temp.acct('test.furra', '7010'))$$,
  'P0001', 'KX007', 'A VAT-registered company must give the rate: KX007');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '2650'))$$, 'P0001', 'KX003', 'The cash account as revenue account: KX003');
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  pg_temp.sales(), pg_temp.acct('test.drini', '7010'))$$, 'P0001', 'KX003', 'Another company''s revenue account: KX003');

-- ---- A company that isn't VAT-registered ----
select lives_ok($$select public.book_z_report(current_setting('test.market')::uuid, '2026-10-15', '50.00', '0.00',
  jsonb_build_array(jsonb_build_object('rate_code', null, 'gross', '50.00')), pg_temp.acct('test.market', '7010'))$$,
  'Market books a day with no VAT rate');
select is((select array_agg(a.code || ' ' || l.debit::text || '/' || l.credit::text || ' ' || coalesce(l.vat_code_id::text, '-') order by a.code)
           from public.z_reports z join public.journal_lines l on l.entry_id = z.entry_id join public.accounts a on a.id = l.account_id
           where z.company_id = current_setting('test.market')::uuid),
  array['2650 50.00/0.00 -', '7010 0.00/50.00 -'], 'Cash 50.00 to sales 50.00, with no VAT line and no card line');
select throws_ok($$select public.book_z_report(current_setting('test.market')::uuid, '2026-10-16', '59.00', '0.00',
  jsonb_build_array(jsonb_build_object('rate_code', 'standard', 'gross', '59.00')), pg_temp.acct('test.market', '7010'))$$,
  'P0001', 'KX007', 'and can''t charge VAT: KX007');

-- ---- Roles and companies ----
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333"}', true);
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX006', 'The owner can''t book: KX006');
select is((select count(*)::int from public.z_reports), 1, 'The owner reads Furra''s Z report');
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', true);
select throws_ok($$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-16', '100.00', '36.00',
  pg_temp.sales(), pg_temp.acct('test.furra', '7010'))$$, 'P0001', 'KX006', 'B can''t book for Furra: KX006');
select is((select count(*)::int from public.z_reports), 0, 'B reads none of Furra''s or Market''s Z reports');
select lives_ok($$select public.book_z_report(current_setting('test.drini')::uuid, '2026-10-15', '118.00', '0.00',
  jsonb_build_array(jsonb_build_object('rate_code', 'standard', 'gross', '118.00')), pg_temp.acct('test.drini', '7010'))$$,
  'B books Drini''s 15 Oct: the same day in another company is its own');
select throws_ok($$insert into public.z_reports (company_id, report_date, cash, card, net_total, vat_total, lines, entry_id)
  values (current_setting('test.drini')::uuid, '2026-10-20', 1, 0, 1, 0, '[]', gen_random_uuid())$$,
  '42501', null, 'Nobody writes z_reports directly');
select throws_ok($$select public.ledger_post_entry(current_setting('test.drini')::uuid, '2026-10-20', 'x', '[]'::jsonb, 'z_report')$$,
  '42501', null, 'nor calls the posting function directly');

-- ---- Append-only ----
reset role;
select throws_ok($$update public.z_reports set cash = 0$$, 'P0001', 'KX011', 'A booked Z report never changes');
select throws_ok($$delete from public.z_reports$$, 'P0001', 'KX011', 'and is never deleted');
select is((select count(*)::int from public.audit_log where action = 'post' and entity = 'journal_entries'
           and entity_id in (select entry_id from public.z_reports)), (select count(*)::int from public.z_reports),
  'Each Z report''s entry has the posting''s audit row');

-- ---------------------------------------------------------------------------
-- From a photo (#330): the draft the AI wrote for it is answered by the booking
-- ---------------------------------------------------------------------------
reset role;
insert into public.documents (id, company_id, storage_path, file_name, mime_type, size_bytes, file_sha256, status)
select v.id::uuid, current_setting('test.furra')::uuid, 'documents/' || current_setting('test.furra') || '/' || v.id, v.n, 'image/png', 10, repeat(v.h, 64), 'waiting'
from (values ('8d000000-0000-0000-0000-000000000001', 'z.png', 'd'), ('8d000000-0000-0000-0000-000000000002', 'fatura.png', 'e')) as v (id, n, h);
insert into public.entry_drafts (id, company_id, source, entry_date, description, document_id, grp, unbalanced_reason) values
  ('8e000000-0000-0000-0000-000000000001', current_setting('test.furra')::uuid, 'ai', '2026-10-20', 'Z', '8d000000-0000-0000-0000-000000000001', 'decide', 'z_report_not_supported'),
  ('8e000000-0000-0000-0000-000000000002', current_setting('test.furra')::uuid, 'ai', '2026-10-20', 'Faturë', '8d000000-0000-0000-0000-000000000002', 'decide', 'amounts_missing');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111"}', true);
select lives_ok($t$select public.book_z_report(current_setting('test.furra')::uuid, '2026-10-20', '100.00', '18.00',
  '[{"rate_code":"standard","gross":"118.00"}]', pg_temp.acct('test.furra', '7010'), '8d000000-0000-0000-0000-000000000001')$t$, 'A Z report is booked from its photo');
select is((select status || '/' || (entry_id = (select z.entry_id from public.z_reports z where z.document_id = '8d000000-0000-0000-0000-000000000001'))::text
           from public.entry_drafts where id = '8e000000-0000-0000-0000-000000000001'), 'posted/true', 'Its draft is posted, with this entry');
select is((select status from public.documents where id = '8d000000-0000-0000-0000-000000000001'), 'done', 'and the photo is done');
select is((select status from public.entry_drafts where id = '8e000000-0000-0000-0000-000000000002'), 'draft', 'Another draft still waits');

select * from finish();
rollback;
