// The VAT return of the open month (#182), read through vat_return_preview (#186) as the signed-in user.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { PeriodContext } from "../periods/queries";
import { parsePreview, type VatPreview } from "./return";

/**
 * null when there is no return to show: the company isn't VAT-registered or the month isn't its own
 * (KX006), or the function isn't on the database yet (PGRST202). Any other error is a real failure.
 */
export async function getVatReturn({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">): Promise<VatPreview | null> {
  if (!company.vat_registered) return null;
  const { data, error } = await db.rpc("vat_return_preview", { p_period_id: period.id });
  if (error) {
    if (error.message === "KX006" || error.code === "PGRST202") return null;
    throw error;
  }
  const preview = parsePreview(data);
  if (!preview) throw new Error("vat_return_preview returned an unexpected shape");
  return preview;
}
