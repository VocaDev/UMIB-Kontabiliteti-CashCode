"use server";

// "Hiqe" on a draft invoice of Muaji (#388): one that a refused or interrupted form left behind. Only a draft goes;
// a posted invoice never changes (KX010 in the database), and row security lets only the admin and the accountant.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { fromDbError, type ActionResult } from "../ledger/errors";
import { parseDraftId } from "../ledger/schema";

export async function removeDraftInvoice(input: unknown): Promise<ActionResult<null>> {
  const parsed = parseDraftId(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  try {
    const db = await createClient();
    const { data: auth } = await db.auth.getUser();
    if (!auth.user) return { ok: false, code: "signedOut" };
    const { data, error } = await db.from("invoices").delete().eq("id", parsed.data.draftId).eq("status", "draft").select("id");
    if (error) return { ok: false, code: fromDbError(error) };
    // Nothing was deleted: not this user's to remove, or posted or removed meanwhile.
    if (!data?.length) return { ok: false, code: "KX006" };
    ["/month", "/periods", "/sales", "/expenses"].forEach((path) => revalidatePath(path));
    return { ok: true, data: null };
  } catch (error) {
    // Only the error's name reaches the log.
    console.error("remove draft invoice failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
