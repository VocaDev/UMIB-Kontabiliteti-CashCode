-- Kontix #125, part 1: the VAT books of a VAT-registered company, as ATK lays them out
-- (notes/kosovo-rules.md, sections 1 and 2). One row per posted journal entry with VAT lines.
-- The column of an amount comes from vat_codes.atk_box (LSH = sales book, LB = purchase book);
-- K1 and K2 are the VAT of the 18% and 8% codes, as posted. Exports filter by month (or quarter).
-- All four views are security_invoker, so a reader sees only the books RLS lets them read.

-- One row per VAT line, with the amount as each book counts it: in the sales book credit - debit,
-- in the purchase book debit - credit, so a reversal (Storno) shows as a negative amount. A reverse
-- charge is in both books: its base (a purchase, so debit - credit) in both, its VAT line on the
-- output VAT account in the sales book and the one on the input VAT account in the purchase book,
-- the same split as the VAT due on the Muaji screen (getVatDue).
create view public.vat_book_lines with (security_invoker = true) as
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
cross join lateral unnest(string_to_array(c.atk_box, ', ')) as box;

-- The document of an entry: the invoice number for an invoice, otherwise the entry number;
-- the partner from the first line that has one.
create view public.vat_book_documents with (security_invoker = true) as
select e.id as entry_id, coalesce(i.number, e.entry_no) as document_no,
       p.name as partner_name, p.nui as partner_nui, p.vat_number as partner_vat_number
from public.journal_entries e
left join public.invoices i on e.source = 'invoice' and i.id = e.source_id and i.company_id = e.company_id
left join lateral (
  select l.partner_id from public.journal_lines l
  where l.entry_id = e.id and l.partner_id is not null order by l.line_no limit 1) lp on true
left join public.partners p on p.id = lp.partner_id;

create view public.vat_sales_book with (security_invoker = true) as
select b.company_id, b.entry_id, b.entry_date,
       extract(year from b.entry_date)::int as year, extract(month from b.entry_date)::int as month,
       (extract(quarter from b.entry_date))::int as quarter,
       d.document_no, d.partner_name, d.partner_nui, d.partner_vat_number,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 9'), 0)   as c9,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 10a'), 0) as c10a,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 10b'), 0) as c10b,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 10c'), 0) as c10c,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box in ('LSH 10a', 'LSH 10b', 'LSH 10c')), 0) as c10,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 11'), 0) as c11,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 12'), 0) as c12,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 16'), 0) as c16,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 20'), 0) as c20,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 24'), 0) as c24,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 28'), 0) as c28,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'tax' and b.vat_rate_code = 'standard'), 0) as k1,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 14'), 0) as c14,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 18'), 0) as c18,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 22'), 0) as c22,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'base' and b.box = 'LSH 26'), 0) as c26,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'tax' and b.vat_rate_code = 'reduced'), 0) as k2,
       coalesce(sum(b.sales_amount) filter (where b.vat_role = 'tax' and b.vat_rate_code in ('standard', 'reduced')), 0) as c30
from public.vat_book_lines b
join public.vat_book_documents d on d.entry_id = b.entry_id
where b.box like 'LSH %'
group by b.company_id, b.entry_id, b.entry_date, d.document_no, d.partner_name, d.partner_nui, d.partner_vat_number;

create view public.vat_purchase_book with (security_invoker = true) as
select b.company_id, b.entry_id, b.entry_date,
       extract(year from b.entry_date)::int as year, extract(month from b.entry_date)::int as month,
       (extract(quarter from b.entry_date))::int as quarter,
       d.document_no, d.partner_name, d.partner_nui, d.partner_vat_number,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 31'), 0) as c31,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 32'), 0) as c32,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 33'), 0) as c33,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 34'), 0) as c34,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 35'), 0) as c35,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 39'), 0) as c39,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 43'), 0) as c43,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 47'), 0) as c47,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 53'), 0) as c53,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 57'), 0) as c57,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 61'), 0) as c61,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 65'), 0) as c65,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'tax' and b.vat_rate_code = 'standard'), 0) as k1,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 37'), 0) as c37,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 41'), 0) as c41,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 45'), 0) as c45,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 49'), 0) as c49,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 51'), 0) as c51,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 55'), 0) as c55,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 59'), 0) as c59,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'base' and b.box = 'LB 63'), 0) as c63,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'tax' and b.vat_rate_code = 'reduced'), 0) as k2,
       coalesce(sum(b.purchase_amount) filter (where b.vat_role = 'tax' and b.vat_rate_code in ('standard', 'reduced')), 0) as c67
from public.vat_book_lines b
join public.vat_book_documents d on d.entry_id = b.entry_id
where b.box like 'LB %'
group by b.company_id, b.entry_id, b.entry_date, d.document_no, d.partner_name, d.partner_nui, d.partner_vat_number;

revoke all on public.vat_book_lines, public.vat_book_documents, public.vat_sales_book, public.vat_purchase_book
  from anon, authenticated, service_role;
grant select on public.vat_book_lines, public.vat_book_documents, public.vat_sales_book, public.vat_purchase_book
  to authenticated;
