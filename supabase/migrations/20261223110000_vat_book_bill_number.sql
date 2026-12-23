-- Kontix #330: a bill read from a photo is in the VAT books under its own number.
--
-- Column 2 of ATK's books is the number of the invoice. An approved AI draft posts an entry without an
-- invoice row, so the purchase book showed the entry number (RK-2026-0009) and not the number on the
-- supplier's bill. The number the AI read stays on the draft (ai_fields), which is frozen once it is posted,
-- and the person who said "Po" saw it. Without a number on the draft, the entry number stays, as before.
--
-- vat_book_documents is where both books, the exports, the PDFs and the return read the document from, so the
-- rule is only here. The columns, the rights and security_invoker are those of 20261212110000_post_vat_case.sql.
create or replace view public.vat_book_documents with (security_invoker = true) as
select e.id as entry_id, coalesce(i.number, vc.document_no, dr.document_no, e.entry_no) as document_no,
       coalesce(p.name, vc.partner_name) as partner_name,
       case when e.source = 'z_report' then '1' else coalesce(p.nui, vc.partner_nui) end as partner_nui,
       p.vat_number as partner_vat_number
from public.journal_entries e
left join public.invoices i on e.source = 'invoice' and i.id = e.source_id and i.company_id = e.company_id
left join public.vat_cases vc on e.source = 'vat_case' and vc.entry_id = e.id and vc.company_id = e.company_id
left join lateral (
  select nullif(btrim(d.ai_fields -> 'fields' ->> 'document_number'), '') as document_no
  from public.entry_drafts d
  where e.source = 'ai' and d.id = e.source_id and d.company_id = e.company_id) dr on true
left join lateral (
  select l.partner_id from public.journal_lines l
  where l.entry_id = e.id and l.partner_id is not null order by l.line_no limit 1) lp on true
left join public.partners p on p.id = lp.partner_id;
