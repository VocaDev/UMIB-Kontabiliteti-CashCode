"use server";

// "Vulos muajin" (#178). seal_period does everything and checks everything: the role, a reason, the
// order of the months and the checklist. This action only checks the input and passes on its code.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { sealErrorCode, type SealErrorCode } from "./errors";
import { parseSeal } from "./schema";

export type SealResult = { ok: true } | { ok: false; code: SealErrorCode };

// The pages that show whether a month is sealed.
const PAGES = ["/month", "/business-summary", "/journal", "/expenses"];

export async function sealMonth(input: unknown): Promise<SealResult> {
  const parsed = parseSeal(input);
  if (!parsed.ok) return parsed;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };

    const { error } = await supabase.rpc("seal_period", { p_period_id: parsed.data.periodId, p_reason: parsed.data.reason });
    if (error) return { ok: false, code: sealErrorCode(error) };
    PAGES.forEach((path) => revalidatePath(path));
    return { ok: true };
  } catch (error) {
    // Only the error's name reaches the log, never the reason.
    console.error("seal month failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
