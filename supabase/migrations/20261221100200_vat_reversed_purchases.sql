-- Kontix #387: a purchase entered without a supplier can be corrected, and no longer blocks its month for good.
--
-- ATK's purchase book needs the seller's NUI (column 4), so a purchase without one can't be declared and its VAT
-- can't be deducted. The way out is a Storno and the same purchase again with its supplier. Until now the books
-- kept both the wrong entry and its Storno, and both were problems.
--
-- What the purchase book shows now, for a domestic purchase that has no supplier NUI and was reversed:
--   * Storno in the same month: neither entry. They cancel out, so no total changes.
--   * Storno in a later month: neither entry, in either month, when the purchase names no supplier at all. Its
--     month can't have been declared with it (it was a problem), so the VAT was never deducted and there is
--     nothing to take back later. The purchase entered again, with its supplier, counts in the month of its date.
--     If the month was declared before the Storno after all, both stay: the Storno takes the deduction back.
--   * A supplier who only lacks the NUI, Storno in a later month: both stay, as for every other entry. Adding the
--     NUI to the supplier clears both months.
-- Every other reversal is untouched: a sale or a purchase with its NUI is in the book of its month, and its
-- Storno is a minus in the book of the month it is dated in.
--
-- vat_book_lines is where both books, the exports, the PDFs and the return read from, so the rule is only here.
-- The columns are those of 20261126150000_vat_books.sql; only the where is new.
create or replace view public.vat_book_lines with (security_invoker = true) as
select e.company_id, e.id as entry_id, e.entry_date, l.vat_role, c.vat_rate_code, box,
       case when c.kind <> 'reverse_charge' then l.credit - l.debit
            when l.vat_role = 'base' then l.debit - l.credit
            when l.account_id = po.account_id then l.credit - l.debit
            else 0 end as sales_amount,
       case when c.kind <> 'reverse_charge' or l.vat_role = 'base' then l.debit - l.credit
            when l.account_id = pi.account_id then l.debit - l.credit
            else 0 end as purchase_amount
from public.journal_entries e
join public.journal_lines l on l.entry_id = e.id
join public.vat_codes c on c.id = l.vat_code_id
left join public.posting_accounts po on po.company_id = e.company_id and po.purpose = 'vat_output'
left join public.posting_accounts pi on pi.company_id = e.company_id and pi.purpose = 'vat_input'
cross join lateral unnest(string_to_array(c.atk_box, ', ')) as box
where not (c.kind = 'input' and exists (
  select 1
  from public.journal_entries o
  join public.journal_entries r on r.reversal_of = o.id
  where o.id = coalesce(e.reversal_of, e.id)
    and not exists (select 1 from public.journal_lines s join public.partners p on p.id = s.partner_id
                    where s.entry_id = o.id and btrim(coalesce(p.nui, '')) <> '')
    and (o.period_id = r.period_id
         or (not exists (select 1 from public.journal_lines s where s.entry_id = o.id and s.partner_id is not null)
             and not exists (select 1 from public.vat_returns f where f.company_id = o.company_id
                             and f.period_id = o.period_id and f.filed_at < r.posted_at)))));

-- vat_return_data, from 20261129110000_vat_return.sql: the second problem is new. The owner and the rights stay.
create or replace function public.vat_return_data(p_company_id uuid, p_year int, p_month int)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sales_cols text[] := array['c9', 'c10a', 'c10b', 'c10c', 'c10', 'c11', 'c12', 'c16', 'c20', 'c24',
    'c28', 'k1', 'c14', 'c18', 'c22', 'c26', 'k2', 'c30'];
  v_purchase_cols text[] := array['c31', 'c32', 'c33', 'c34', 'c35', 'c39', 'c43', 'c47', 'c53', 'c57',
    'c61', 'c65', 'k1', 'c37', 'c41', 'c45', 'c49', 'c51', 'c55', 'c59', 'c63', 'k2', 'c67'];
  v_sales     jsonb;
  v_purchases jsonb;
  v_problems  jsonb;
begin
  with s as (
    select kv.key, sum(kv.value::numeric) as v
    from public.vat_sales_book b
    cross join lateral jsonb_each(to_jsonb(b)) kv
    where b.company_id = p_company_id and b.year = p_year and b.month = p_month and kv.key = any (v_sales_cols)
    group by kv.key)
  select jsonb_object_agg(c, coalesce(s.v, 0)::numeric(18,2)::text) into v_sales
  from unnest(v_sales_cols) as c left join s on s.key = c;

  with s as (
    select kv.key, sum(kv.value::numeric) as v
    from public.vat_purchase_book b
    cross join lateral jsonb_each(to_jsonb(b)) kv
    where b.company_id = p_company_id and b.year = p_year and b.month = p_month and kv.key = any (v_purchase_cols)
    group by kv.key)
  select jsonb_object_agg(c, coalesce(s.v, 0)::numeric(18,2)::text) into v_purchases
  from unnest(v_purchase_cols) as c left join s on s.key = c;

  select coalesce(jsonb_agg(jsonb_build_object(
      'problem', 'missing_supplier_nui', 'entry_id', b.entry_id, 'entry_date', b.entry_date,
      'document_no', b.document_no, 'partner_name', b.partner_name) order by b.entry_date, b.document_no), '[]'::jsonb)
  into v_problems
  from public.vat_purchase_book b
  where b.company_id = p_company_id and b.year = p_year and b.month = p_month
    and coalesce(btrim(b.partner_nui), '') = ''
    and (b.c31 <> 0 or b.c33 <> 0 or b.c43 <> 0 or b.c45 <> 0 or b.c47 <> 0 or b.c49 <> 0);

  -- VAT that no book shows (#385): entries posted before a VAT line had to have a code
  select v_problems || coalesce(jsonb_agg(jsonb_build_object(
      'problem', 'missing_vat_code', 'entry_id', w.entry_id, 'entry_date', w.entry_date,
      'document_no', w.entry_no, 'partner_name', null) order by w.entry_date, w.entry_no), '[]'::jsonb)
  into v_problems
  from public.periods p
  cross join lateral public.vat_entries_without_code(p.company_id, p.id) w
  where p.company_id = p_company_id and p.year = p_year and p.month = p_month;

  return jsonb_build_object(
    'sales', v_sales,
    'purchases', v_purchases,
    'sales_vat', v_sales ->> 'c30',
    'purchase_vat', v_purchases ->> 'c67',
    'vat_due', ((v_sales ->> 'c30')::numeric - (v_purchases ->> 'c67')::numeric)::numeric(18,2)::text,
    'problems', v_problems);
end;
$$;
