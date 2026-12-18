"use server";

// "Paguaj dhe ruaj", step 4 of the VAT return (#182). file_vat_return (#186) does everything and checks
// everything: the role, a VAT-registered company, the month has ended, no problem left, once per month.
// This action only checks the input and passes on its code.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { filingErrorCode, parseFiling, type FilingErrorCode } from "./return";

export type FilingResult = { ok: true } | { ok: false; code: FilingErrorCode };

// The pages that show the month's VAT.
const PAGES = ["/month", "/vat", "/periods", "/business-summary"];

export async function fileVatReturn(input: unknown): Promise<FilingResult> {
  const parsed = parseFiling(input);
  if (!parsed.ok) return parsed;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };

    const { error } = await supabase.rpc("file_vat_return", { p_period_id: parsed.data.periodId, p_edi_ref: parsed.data.ediRef });
    if (error) return { ok: false, code: filingErrorCode(error) };
    PAGES.forEach((path) => revalidatePath(path));
    return { ok: true };
  } catch (error) {
    // Only the error's name reaches the log, never the EDI number.
    console.error("file VAT return failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
