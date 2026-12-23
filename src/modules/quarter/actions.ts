"use server";

// "Regjistro si të deklaruar" (#392): declare_quarter computes the quarter again, posts what is to pay and keeps the return.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { fromDbError, type ActionResult } from "../ledger/errors";
import { parseQuarterReturn } from "./calc";

const PAGES = ["/month", "/periods", "/expenses", "/journal", "/deadlines", "/business-summary", "/business-reports"];

export async function declareQuarter(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseQuarterReturn(input);
  if (!parsed) return { ok: false, code: "invalid" };
  try {
    const supabase = await createClient();
    const { data: session } = await supabase.auth.getUser();
    if (!session.user) return { ok: false, code: "signedOut" };
    const { data, error } = await supabase.rpc("declare_quarter", {
      p_company_id: parsed.companyId, p_year: parsed.year, p_quarter: parsed.quarter, p_activities: parsed.activities,
    });
    if (error) return { ok: false, code: fromDbError(error) };
    if (typeof data !== "string") return { ok: false, code: "failed" };
    PAGES.forEach((page) => revalidatePath(page));
    return { ok: true, data: null };
  } catch (error) {
    // Only the error's name reaches the log, never an amount.
    console.error("quarter return failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
