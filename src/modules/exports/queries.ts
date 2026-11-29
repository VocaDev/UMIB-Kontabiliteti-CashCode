import { readRows } from "../../lib/supabase/read";
import { periodEnd, periodStart } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import { VAT_BOOK_COLUMNS, type VatBook, type VatBookRow } from "./books";

/**
 * One month of a VAT book, from the views of #125 (RLS: only the reader's companies). The month is an
 * entry_date range, not the computed year and month, so the (company_id, entry_date) index is used.
 */
export function getVatBook({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">, book: VatBook) {
  const select = ["entry_date", "document_no", "partner_name", "partner_nui", "partner_vat_number",
    ...VAT_BOOK_COLUMNS[book].map((column) => `${column}::text`)].join(",");
  return readRows<VatBookRow>((from, to) => db.from(book === "sales" ? "vat_sales_book" : "vat_purchase_book")
    .select(select).eq("company_id", company.id).gte("entry_date", periodStart(period)).lte("entry_date", periodEnd(period))
    .order("entry_date").order("document_no").order("entry_id").range(from, to)
    .overrideTypes<VatBookRow[], { merge: false }>());
}
