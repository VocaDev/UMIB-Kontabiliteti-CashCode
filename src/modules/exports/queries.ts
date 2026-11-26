import { readRows } from "../../lib/supabase/read";
import type { PeriodContext } from "../periods/queries";
import { VAT_BOOK_COLUMNS, type VatBook, type VatBookRow } from "./books";

/** One month of a VAT book, from the views of #125 (RLS: only the reader's companies). */
export function getVatBook({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">, book: VatBook) {
  const select = ["entry_date", "document_no", "partner_name", "partner_nui", "partner_vat_number",
    ...VAT_BOOK_COLUMNS[book].map((column) => `${column}::text`)].join(",");
  return readRows<VatBookRow>((from, to) => db.from(book === "sales" ? "vat_sales_book" : "vat_purchase_book")
    .select(select).eq("company_id", company.id).eq("year", period.year).eq("month", period.month)
    .order("entry_date").order("document_no").order("entry_id").range(from, to)
    .overrideTypes<VatBookRow[], { merge: false }>());
}
