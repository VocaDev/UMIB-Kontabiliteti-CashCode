// The VAT return of the open month (#182), read through vat_return_preview (#186) as the signed-in user.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { cache } from "react";
import { readRows } from "../../lib/supabase/read";
import { periodEnd, periodStart } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import { parsePreview, type VatPreview } from "./return";

/**
 * Read once per request: Muaji asks for it here and through getVatDue.
 * null when there is no return to show: the company isn't VAT-registered or the month isn't its own
 * (KX006), or the function isn't on the database yet (PGRST202). Any other error is a real failure.
 */
export const getVatReturn = cache(async ({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">): Promise<VatPreview | null> => {
  if (!company.vat_registered) return null;
  const { data, error } = await db.rpc("vat_return_preview", { p_period_id: period.id });
  if (error) {
    if (error.message === "KX006" || error.code === "PGRST202") return null;
    throw error;
  }
  const preview = parsePreview(data);
  if (!preview) throw new Error("vat_return_preview returned an unexpected shape");
  return preview;
});

/**
 * B32: how many rows of the month's purchase book come from posted entries that are not supplier invoices
 * (a typed expense, an entry by hand). The book is built from the ledger, so these rows can have blank
 * supplier columns, and Muaji says so.
 */
export async function countLedgerPurchaseRows({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">): Promise<number> {
  const rows = await readRows<{ entry_id: string }>((from, to) => db.from("vat_purchase_book").select("entry_id")
    .eq("company_id", company.id).gte("entry_date", periodStart(period)).lte("entry_date", periodEnd(period))
    .order("entry_id").range(from, to));
  const ids = [...new Set(rows.map((row) => row.entry_id))];
  let count = 0;
  // In pieces of 100, so the ids fit in the request's URL.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db.from("journal_entries").select("id")
      .eq("company_id", company.id).in("id", ids.slice(i, i + 100)).neq("source", "invoice");
    if (error) throw error;
    count += data.length;
  }
  return count;
}
