"use server";

// "Sa mall ju ka mbetur?" on Muaji (#392): post_stock_count computes the cost of the goods sold and posts it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { toCents } from "../../lib/money";
import { createClient } from "../../lib/supabase/server";
import { fromDbError, type ActionResult } from "./errors";

const PAGES = ["/month", "/periods", "/expenses", "/journal", "/year-end", "/business-summary", "/business-reports"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;

export async function postStockCount(input: unknown): Promise<ActionResult<null>> {
  const raw = typeof input === "object" && input !== null ? input as Record<string, unknown> : {};
  if (typeof raw.periodId !== "string" || !UUID.test(raw.periodId)) return { ok: false, code: "invalid" };
  // 0.00 is a real answer: everything was sold.
  if (typeof raw.counted !== "string" || !AMOUNT.test(raw.counted) || toCents(raw.counted) < BigInt(0)) return { ok: false, code: "KX007" };
  try {
    const supabase = await createClient();
    const { data: session } = await supabase.auth.getUser();
    if (!session.user) return { ok: false, code: "signedOut" };
    const { data, error } = await supabase.rpc("post_stock_count", { p_period_id: raw.periodId, p_counted: raw.counted });
    if (error) return { ok: false, code: fromDbError(error) };
    if (typeof data !== "string") return { ok: false, code: "failed" };
    PAGES.forEach((page) => revalidatePath(page));
    return { ok: true, data: null };
  } catch (error) {
    // Only the error's name reaches the log, never an amount.
    console.error("stock count failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
