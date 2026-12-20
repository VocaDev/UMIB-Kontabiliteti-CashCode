"use server";

// "Llogari e re" (#226): adds an account to the chart of the open company, as the signed-in user. Row security
// lets only an admin or an accountant add one ("add accounts as accountant"), and the table's unique key refuses
// a code the company has already. No ledger table is written here: an account is the chart, not an entry.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import type { ActionResult } from "./errors";
import { parseNewAccount, type AccountErrorCode } from "./account-schema";

export async function addAccount(input: unknown): Promise<ActionResult<{ accountId: string }, AccountErrorCode>> {
  const parsed = parseNewAccount(input);
  if (!parsed.ok) return parsed;
  const { companyId, code, nameSq, nameEn, type } = parsed.data;
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, code: "signedOut" };
    const { data, error } = await supabase.from("accounts")
      .insert({ company_id: companyId, code, name_sq: nameSq, name_en: nameEn, type, is_postable: true, is_active: true })
      .select("id").single();
    if (error) {
      if (error.code === "23505") return { ok: false, code: "codeTaken" };
      // 42501: row security refused it, so the user is not an admin or an accountant of this company.
      if (error.code === "42501") return { ok: false, code: "KX006" };
      return { ok: false, code: "failed" };
    }
    revalidatePath("/chart-of-accounts");
    revalidatePath("/journal/new");
    return { ok: true, data: { accountId: data.id } };
  } catch (error) {
    console.error("addAccount failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
