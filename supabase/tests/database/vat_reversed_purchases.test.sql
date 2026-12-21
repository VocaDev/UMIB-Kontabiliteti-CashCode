-- Kontix #387: a purchase without a supplier is corrected with a Storno and the purchase again with its
-- supplier, and the month can be declared. Every expected number is worked out by hand in the comments.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email) values ('38700000-0000-0000-0000-000000000001', 'a@storno.test');
select set_config('request.jwt.claims', '{"sub":"38700000-0000-0000-0000-000000000001"}', true);
select set_config('test.co', public.create_company('Biznesi im', null, null, true, null, 2025)::text, true);
insert into public.partners (id, company_id, name, nui, kind) values
  ('38700000-0000-0000-0000-0000000000f1', current_setting('test.co')::uuid, 'Furnitori me NUI', '811000001', 'supplier'),
  ('38700000-0000-0000-0000-0000000000f2', current_setting('test.co')::uuid, 'Furnitori pa NUI', null, 'supplier');

create function pg_temp.month_id(p_month int) returns uuid language sql as $$
  select p.id from public.periods p where p.company_id = current_setting('test.co')::uuid and p.year = 2025 and p.month = p_month;
$$;
-- A cash purchase of p_net + 18%, or a cash sale; p_partner 1 has a NUI, 2 doesn't, null is no supplier
create function pg_temp.trade(p_kind text, p_date date, p_net numeric, p_partner int default null) returns uuid language sql as $$
  select public.post_entry(current_setting('test.co')::uuid, p_date, p_kind, (
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'account_id', (select a.id from public.accounts a where a.company_id = current_setting('test.co')::uuid and a.code = x.code),
      case when x.debit = (p_kind = 'purchase') then 'debit' else 'credit' end, x.amount::numeric(18,2)::text,
      'vat_code_id', case when x.role is not null then (select v.id from public.vat_codes v where v.code = case p_kind when 'purchase' then 'in_18' else 'out_18' end) end,
      'vat_role', x.role, 'partner_id', case when p_partner is not null then '38700000-0000-0000-0000-0000000000f' || p_partner end)))
    from (values (case p_kind when 'purchase' then '6600' else '7010' end, true, p_net, 'base'),
                 (case p_kind when 'purchase' then '4710' else '4720' end, true, p_net * 0.18, 'tax'),
                 ('2650', false, p_net * 1.18, null)) x (code, debit, amount, role)));
$$;
-- output VAT / input VAT / result / how many problems
create function pg_temp.figures(p_month int) returns text language sql as $$
  select (p ->> 'sales_vat') || '/' || (p ->> 'purchase_vat') || '/' || (p ->> 'vat_due') || '/' || jsonb_array_length(p -> 'problems')
  from public.vat_return_preview(pg_temp.month_id(p_month)) p;
$$;
create function pg_temp.book(p_month int) returns text language sql as $$
  select coalesce(string_agg(b.c43 || ':' || coalesce(b.partner_name, '-'), ', ' order by b.c43, b.partner_name), 'empty')
  from public.vat_purchase_book b where b.company_id = current_setting('test.co')::uuid and b.year = 2025 and b.month = p_month;
$$;
grant execute on function pg_temp.month_id(int), pg_temp.trade(text, date, numeric, int), pg_temp.figures(int), pg_temp.book(int) to authenticated;
set local role authenticated;

-- ---------------------------------------------------------------------------
-- The same month. A sale of 1000 (180.00 of VAT), a purchase of 100 (18.00) without a supplier.
-- ---------------------------------------------------------------------------
select pg_temp.trade('sale', '2025-01-05', 1000);
select set_config('test.jan', pg_temp.trade('purchase', '2025-01-10', 100)::text, true);
select is(pg_temp.figures(1), '180.00/18.00/162.00/1', 'Without a supplier: one problem');
select throws_ok($$select public.file_vat_return(pg_temp.month_id(1), 'EDI-1')$$, 'P0001', 'KX009', 'and January can''t be declared');
select lives_ok($$select public.reverse_entry(current_setting('test.jan')::uuid, '2025-01-20', 'Pa furnitor')$$, 'Storno in January');
select is(pg_temp.figures(1), '180.00/0.00/180.00/0', 'No problem is left, and the two cancel out');
select is(pg_temp.book(1), 'empty', 'Neither the entry nor its Storno is in the purchase book ATK gets');
select pg_temp.trade('purchase', '2025-01-10', 100, 1);
select is(pg_temp.figures(1), '180.00/18.00/162.00/0', 'With the supplier: 18.00 deducted once');
select is(pg_temp.book(1), '100.00:Furnitori me NUI', 'One row, with its supplier');
select is(public.file_vat_return(pg_temp.month_id(1), 'EDI-1') ->> 'to_pay', '162.00', 'January is declared: 180.00 - 18.00 = 162.00');
select is((select sum(l.debit - l.credit)::text from public.journal_lines l join public.accounts a on a.id = l.account_id
           where l.company_id = current_setting('test.co')::uuid and a.code = '4710'), '18.00', 'The ledger agrees: 18.00 on 4710');

-- ---------------------------------------------------------------------------
-- A later month. February: a purchase of 200 (36.00) without a supplier; its Storno is dated in March, and the
-- purchase is entered again in March. The VAT is deducted once, in March, and February has nothing to declare of it.
-- ---------------------------------------------------------------------------
select pg_temp.trade('sale', '2025-02-05', 1000);
select set_config('test.feb', pg_temp.trade('purchase', '2025-02-10', 200)::text, true);
select is(pg_temp.figures(2), '180.00/36.00/144.00/1', 'February: one problem');
select public.reverse_entry(current_setting('test.feb')::uuid, '2025-03-02', 'Pa furnitor');
select is(pg_temp.figures(2), '180.00/0.00/180.00/0', 'Storno in March: February deducts nothing for it and can be declared');
select is(pg_temp.figures(3), '0.00/0.00/0.00/0', 'March takes nothing back, because February never deducted it');
select pg_temp.trade('purchase', '2025-03-03', 200, 1);
select is(pg_temp.figures(3), '0.00/36.00/-36.00/0', 'Entered again in March with its supplier: 36.00 once');
select is(public.file_vat_return(pg_temp.month_id(2), 'EDI-2') ->> 'to_pay', '180.00', 'February is declared: 180.00');
select is(pg_temp.figures(2) || ' ' || pg_temp.figures(3), '180.00/0.00/180.00/0 0.00/36.00/-36.00/0', 'Declaring February changes neither book');
select lives_ok($$select public.file_vat_return(pg_temp.month_id(3), 'EDI-3')$$, 'March is declared too');

-- ---------------------------------------------------------------------------
-- A supplier who only lacks the NUI, Storno in a later month: both stay, until the NUI is added
-- ---------------------------------------------------------------------------
select set_config('test.apr', pg_temp.trade('purchase', '2025-04-10', 50, 2)::text, true);
select public.reverse_entry(current_setting('test.apr')::uuid, '2025-05-02', 'Kthim malli');
select is(pg_temp.figures(4) || ' ' || pg_temp.figures(5), '0.00/9.00/-9.00/1 0.00/-9.00/9.00/1', 'April +9.00 and May -9.00, both waiting for the NUI');
reset role;
update public.partners set nui = '811000002' where id = '38700000-0000-0000-0000-0000000000f2';
set local role authenticated;
select is(pg_temp.figures(4) || ' ' || pg_temp.figures(5), '0.00/9.00/-9.00/0 0.00/-9.00/9.00/0', 'The NUI clears both, and no amount changes');

-- ---------------------------------------------------------------------------
-- Everything else stays in both books: a sale and a purchase with a NUI, reversed in the next month
-- ---------------------------------------------------------------------------
select set_config('test.sale', pg_temp.trade('sale', '2025-06-10', 300)::text, true);
select set_config('test.buy', pg_temp.trade('purchase', '2025-06-11', 100, 1)::text, true);
select public.reverse_entry(current_setting('test.sale')::uuid, '2025-07-01', 'Kthim');
select public.reverse_entry(current_setting('test.buy')::uuid, '2025-07-01', 'Kthim');
select is(pg_temp.figures(6), '54.00/18.00/36.00/0', 'June: the sale was made in June, so its 54.00 are declared in June');
select is(pg_temp.figures(7), '-54.00/-18.00/-36.00/0', 'July takes both back');

-- A sale without a customer is no problem and is never hidden: a cash sale has none
select set_config('test.cash', pg_temp.trade('sale', '2025-08-10', 100)::text, true);
select public.reverse_entry(current_setting('test.cash')::uuid, '2025-08-11', 'Gabim');
select is((select string_agg(b.c12::text, ', ' order by b.c12) from public.vat_sales_book b
           where b.company_id = current_setting('test.co')::uuid and b.month = 8), '-100.00, 100.00', 'A sale and its Storno stay in the sales book');

-- ---------------------------------------------------------------------------
-- A month declared with the purchase in it (possible only in old data): its Storno takes the deduction back
-- ---------------------------------------------------------------------------
select set_config('test.sep', pg_temp.trade('purchase', '2025-09-10', 100)::text, true);
reset role;
insert into public.vat_returns (company_id, period_id, edi_ref, sales_vat, purchase_vat, vat_due, boxes, filed_at)
values (current_setting('test.co')::uuid, pg_temp.month_id(9), 'EDI-9', 0, 18, -18, '{}', now() - interval '1 day');
set local role authenticated;
select public.reverse_entry(current_setting('test.sep')::uuid, '2025-10-02', 'Pa furnitor');
select is(pg_temp.book(9) || ' ' || pg_temp.book(10), '100.00:- -100.00:-', 'September deducted it, so October takes it back');
select is(split_part(pg_temp.figures(10), '/', 2), '-18.00', '18.00 less to deduct in October');

-- The rights and the reader: the books are read as the user
select is((select count(*)::int from public.vat_purchase_book b where b.company_id = current_setting('test.co')::uuid and b.month = 1), 1, 'The user reads the book');
select set_config('request.jwt.claims', '{"sub":"38700000-0000-0000-0000-0000000000ff"}', true);
select is((select count(*)::int from public.vat_book_lines b where b.company_id = current_setting('test.co')::uuid), 0, 'A stranger reads nothing');
select set_config('request.jwt.claims', '{"sub":"38700000-0000-0000-0000-000000000001"}', true);
select is(public.verify_chain(current_setting('test.co')::uuid), null::bigint, 'The chain is whole');
select is((select count(*)::int from public.journal_entries e where e.company_id = current_setting('test.co')::uuid and e.reversal_of is not null), 7,
  'Nothing is removed from the ledger: every Storno is there');
select is((select sum(l.debit)::text || '/' || sum(l.credit)::text from public.journal_lines l where l.company_id = current_setting('test.co')::uuid)
  , (select sum(b.debit)::text || '/' || sum(b.credit)::text from public.account_balances b where b.company_id = current_setting('test.co')::uuid),
  'and the balances still equal the lines');

select * from finish();
rollback;
