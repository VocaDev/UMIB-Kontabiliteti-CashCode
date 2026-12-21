-- Kontix #384: the VAT credit of the months before is used first (box 68 of ATK's form), and only what is
-- left is asked for (box 72). Every expected number here is worked out by hand in the comment above it.
-- Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values ('38400000-0000-0000-0000-000000000001', 'a@credit.test');
select set_config('request.jwt.claims', '{"sub":"38400000-0000-0000-0000-000000000001"}', true);
select set_config('test.' || x, public.create_company('Kompania ' || x, null, null, true, null, 2025)::text, true)
from unnest(array['one', 'two', 'chain', 'gap', 'late']) x;

create function pg_temp.month_id(p_company text, p_month int) returns uuid language sql as $$
  select p.id from public.periods p where p.company_id = current_setting('test.' || p_company)::uuid and p.year = 2025 and p.month = p_month;
$$;
-- A month's VAT: a cash sale with p_out of output VAT and a purchase with p_in of input VAT, both at 18%.
-- The base is the VAT / 0.18; the amounts below are chosen so the cents are exact or rounded as on a receipt.
create function pg_temp.month_vat(p_company text, p_month int, p_out numeric, p_in numeric) returns void language plpgsql as $$
declare
  v_company uuid := current_setting('test.' || p_company)::uuid;
  v_vat numeric; v_code text; v_net text;
begin
  foreach v_code in array array['out_18', 'in_18'] loop
    v_vat := case v_code when 'out_18' then p_out else p_in end;
    continue when v_vat = 0;
    v_net := round(v_vat / 0.18, 2)::text;
    perform public.post_entry(v_company, make_date(2025, p_month, 10), v_code, (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'account_id', (select a.id from public.accounts a where a.company_id = v_company and a.code = x.code),
        'debit', x.debit, 'credit', x.credit, 'partner_id', x.partner,
        'vat_code_id', case when x.role is not null then (select c.id from public.vat_codes c where c.code = v_code) end, 'vat_role', x.role)))
      from (
        select '2650' as code, (v_net::numeric + v_vat)::text as debit, null as credit, null as role, null::uuid as partner where v_code = 'out_18'
        union all select '7010', null, v_net, 'base', null where v_code = 'out_18'
        union all select '4720', null, v_vat::text, 'tax', null where v_code = 'out_18'
        union all select '6600', v_net, null, 'base', s.id from public.partners s where v_code = 'in_18' and s.company_id = v_company
        union all select '4710', v_vat::text, null, 'tax', s.id from public.partners s where v_code = 'in_18' and s.company_id = v_company
        union all select '2650', null, (v_net::numeric + v_vat)::text, null, s.id from public.partners s where v_code = 'in_18' and s.company_id = v_company) x));
  end loop;
end;
$$;
-- result | credit before | to pay | credit left | the month that is waited for
create function pg_temp.figures(p_company text, p_month int) returns text language sql as $$
  select (p ->> 'vat_due') || ' | ' || (p ->> 'credit_before') || ' | ' || (p ->> 'to_pay') || ' | ' || (p ->> 'credit_left')
         || ' | ' || coalesce(p ->> 'credit_waits_for', '-')
  from public.vat_return_preview(pg_temp.month_id(p_company, p_month)) p;
$$;
grant execute on function pg_temp.month_id(text, int), pg_temp.month_vat(text, int, numeric, numeric), pg_temp.figures(text, int) to authenticated;

insert into public.partners (company_id, name, nui, kind)
select current_setting('test.' || x)::uuid, 'Furnitori', '811000001', 'supplier' from unnest(array['one', 'two', 'chain', 'gap', 'late']) x;

select ok(not has_function_privilege('authenticated', 'public.vat_credit_before(uuid, int, int)', 'execute')
  and not has_function_privilege('authenticated', 'public.vat_credit_data(uuid, int, int, numeric)', 'execute')
  and not has_function_privilege('service_role', 'public.vat_credit_data(uuid, int, int, numeric)', 'execute'),
  'Nobody calls the internal credit functions');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- The example of the issue. October: 18.00 output, 54.00 input: 18 - 54 = -36.00.
-- November: 72.00 output, 18.00 input: 72 - 18 = 54.00. To pay 54 - 36 = 18.00, nothing left.
-- ---------------------------------------------------------------------------
select pg_temp.month_vat('one', 10, 18, 54);
select pg_temp.month_vat('one', 11, 72, 18);
select is(pg_temp.figures('one', 10), '-36.00 | 0.00 | 0.00 | 36.00 | -', 'October: 36.00 of credit, nothing to pay');
select is(pg_temp.figures('one', 11), '54.00 | 0.00 | 54.00 | 0.00 | 2025-10',
  'Until October is declared its credit isn''t counted, and November says that it waits for October');
select set_config('test.boxes', (public.vat_return_preview(pg_temp.month_id('one', 11)) - 'credit_before' - 'to_pay' - 'credit_left' - 'credit_waits_for')::text, true);
select lives_ok($$select public.file_vat_return(pg_temp.month_id('one', 10), 'EDI-10')$$, 'October is declared');
select is(pg_temp.figures('one', 11), '54.00 | 36.00 | 18.00 | 0.00 | -', 'November: 54.00 - 36.00 = 18.00 to pay');
select is((public.vat_return_preview(pg_temp.month_id('one', 11)) - 'credit_before' - 'to_pay' - 'credit_left' - 'credit_waits_for')::text,
  current_setting('test.boxes'), 'The boxes and the result of November itself don''t change');
select is((select (f ->> 'vat_due') || '/' || (f ->> 'credit_before') || '/' || (f ->> 'to_pay') || '/' || (f ->> 'credit_left')
           from public.file_vat_return(pg_temp.month_id('one', 11), 'EDI-11') f), '54.00/36.00/18.00/0.00', 'Filing November returns the same numbers');
select is(pg_temp.figures('one', 11), '54.00 | 36.00 | 18.00 | 0.00 | -', 'A declared month keeps the credit it was declared with');
select is((select r.credit_before::text from public.vat_returns r where r.period_id = pg_temp.month_id('one', 11)), '36.00', 'The return keeps box 68');
select is(pg_temp.figures('one', 12), '0.00 | 0.00 | 0.00 | 0.00 | -', 'December: the 36.00 are used up');

-- ---------------------------------------------------------------------------
-- The second company of the issue. October -360.00. November 127.32: nothing to pay, 360 - 127.32 = 232.68 left.
-- December 300.00: 300 - 232.68 = 67.32 to pay.
-- ---------------------------------------------------------------------------
select pg_temp.month_vat('two', 10, 0, 360);
select public.file_vat_return(pg_temp.month_id('two', 10), 'EDI-10');
select pg_temp.month_vat('two', 11, 127.32, 0);
select is(pg_temp.figures('two', 11), '127.32 | 360.00 | 0.00 | 232.68 | -', '-360.00, then 127.32: 0.00 to pay, 232.68 left');
select public.file_vat_return(pg_temp.month_id('two', 11), 'EDI-11');
select pg_temp.month_vat('two', 12, 300, 0);
select is(pg_temp.figures('two', 12), '300.00 | 232.68 | 67.32 | 0.00 | -', 'The rest goes on: 300.00 - 232.68 = 67.32');

-- ---------------------------------------------------------------------------
-- Two credit months in a row, then a month without VAT: -36 and -64 make 100.00, September changes nothing,
-- October 118.00 pays 18.00.
-- ---------------------------------------------------------------------------
select pg_temp.month_vat('chain', 7, 18, 54);
select pg_temp.month_vat('chain', 8, 0, 64);
select public.file_vat_return(pg_temp.month_id('chain', 7), 'EDI-07');
select is(pg_temp.figures('chain', 8), '-64.00 | 36.00 | 0.00 | 100.00 | -', 'Two credit months add up: 36.00 + 64.00 = 100.00');
select public.file_vat_return(pg_temp.month_id('chain', 8), 'EDI-08');
select pg_temp.month_vat('chain', 10, 118, 0);
select is(pg_temp.figures('chain', 10), '118.00 | 100.00 | 18.00 | 0.00 | -',
  'A month without VAT in between isn''t waited for, and the credit goes through it');
select is(pg_temp.figures('chain', 7), '-36.00 | 0.00 | 0.00 | 36.00 | -', 'July keeps its own figures');

-- ---------------------------------------------------------------------------
-- An undeclared month in between. July -50.00 declared, August 20.00 not, September 40.00.
-- September waits for August: no credit yet. August declared: 50 - 20 = 30 left, September 40 - 30 = 10.00.
-- ---------------------------------------------------------------------------
select pg_temp.month_vat('gap', 7, 0, 50);
select public.file_vat_return(pg_temp.month_id('gap', 7), 'EDI-07');
select pg_temp.month_vat('gap', 8, 20, 0);
select pg_temp.month_vat('gap', 9, 40, 0);
select is(pg_temp.figures('gap', 8), '20.00 | 50.00 | 0.00 | 30.00 | -', 'August uses 20.00 of the 50.00');
select is(pg_temp.figures('gap', 9), '40.00 | 0.00 | 40.00 | 0.00 | 2025-08', 'September: the credit waits for August');
select public.file_vat_return(pg_temp.month_id('gap', 8), 'EDI-08');
select is(pg_temp.figures('gap', 9), '40.00 | 30.00 | 10.00 | 0.00 | -', 'August declared: 40.00 - 30.00 = 10.00');

-- ---------------------------------------------------------------------------
-- A month declared late never uses a credit twice. July -50.00, September 40.00 uses 40 of it (August had no
-- VAT then). August then gets 30.00 of VAT and is declared late: only 50 - 40 = 10 is left for it, so 20.00 to pay.
-- October 5.00: everything is used, 5.00 to pay.
-- ---------------------------------------------------------------------------
select pg_temp.month_vat('late', 7, 0, 50);
select public.file_vat_return(pg_temp.month_id('late', 7), 'EDI-07');
select pg_temp.month_vat('late', 9, 40, 0);
select is(public.file_vat_return(pg_temp.month_id('late', 9), 'EDI-09') ->> 'to_pay', '0.00', 'September uses 40.00 of July''s 50.00');
select pg_temp.month_vat('late', 8, 30, 0);
select is(pg_temp.figures('late', 8), '30.00 | 10.00 | 20.00 | 0.00 | -', 'August, declared late, gets only the 10.00 that are left');
select public.file_vat_return(pg_temp.month_id('late', 8), 'EDI-08');
select pg_temp.month_vat('late', 10, 5, 0);
select is(pg_temp.figures('late', 10), '5.00 | 0.00 | 5.00 | 0.00 | -', 'October: 50 - 40 - 10 = 0.00 left, 5.00 to pay');

reset role;
select is((select l.data ->> 'to_pay' from public.audit_log l where l.action = 'file_vat'
           and l.company_id = current_setting('test.one')::uuid and l.data ->> 'month' = '11'), '18.00', 'The history keeps what was to pay');
select throws_ok($$update public.vat_returns set credit_before = 0$$, 'P0001', 'KX011', 'The credit of a declared month can''t be changed');
select is((select sum(greatest(-vat_due, 0)) - sum(least(credit_before, greatest(vat_due, 0))) >= 0
           from public.vat_returns where company_id = current_setting('test.late')::uuid), true, 'Never more credit used than given');

select * from finish();
rollback;
