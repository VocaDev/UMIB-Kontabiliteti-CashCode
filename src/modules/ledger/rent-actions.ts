"use server";

// "A e mbani tatimin në qira?" on Muaji (#392): post_rent_tax withholds the tax of a posted rent, or records that the
// landlord is exempt. The database computes the amount and checks the role, the month and that it isn't done twice.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { fromDbError, type ActionResult } from "./errors";
import { parseRentAnswer } from "./rent-schema";

const PAGES = ["/month", "/periods", "/expenses", "/journal", "/deadlines", "/business-summary", "/business-reports"];

export async function answerRentTax(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseRentAnswer(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  try {
    const supabase = await createClient();
    const { data: session } = await supabase.auth.getUser();
    if (!session.user) return { ok: false, code: "signedOut" };
    const { data, error } = await supabase.rpc("post_rent_tax", { p_entry_id: parsed.data.entryId, p_decision: parsed.data.decision });
    if (error) return { ok: false, code: fromDbError(error) };
    if (typeof data !== "string") return { ok: false, code: "failed" };
    PAGES.forEach((page) => revalidatePath(page));
    return { ok: true, data: null };
  } catch (error) {
    // Only the error's name reaches the log, never an amount or a name.
    console.error("rent tax action failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
