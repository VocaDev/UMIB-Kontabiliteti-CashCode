"use server";

// "Gjendja fillestare" (#121): one draft with source "opening", then post_draft. Nothing here writes the ledger
// itself: the lines go through saveDraft and postDraft, and so through save_draft, post_draft and ledger_post_entry.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { postDraft, rejectDraft, saveDraft } from "./actions";
import { buildOpeningLines, CAPITAL_ACCOUNT_CODE, parseOpening, type OpeningPurpose, type OpeningResult } from "./opening";
import { getActiveOpening, getOpeningDate } from "./opening-queries";

/** Who may enter opening balances. The database checks the role again in post_entry (KX006). */
const ROLES = ["admin", "accountant"];

/**
 * Posts the opening balances of a company. Refused when the company already has an opening entry that was not reversed.
 * If the draft is saved but cannot be posted, it is rejected, so no stale draft is left behind.
 */
export async function postOpeningBalances(input: unknown): Promise<OpeningResult<{ entryId: string }>> {
  const parsed = parseOpening(input);
  if (!parsed.ok) return parsed;
  const { companyId, description, amounts } = parsed.data;

  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, code: "signedOut" };

    const member = await supabase.from("company_members").select("role")
      .eq("company_id", companyId).eq("user_id", auth.user.id).maybeSingle();
    if (member.error) return { ok: false, code: "failed" };
    if (!member.data || !ROLES.includes(member.data.role)) return { ok: false, code: "KX006" };

    if (await getActiveOpening(supabase, companyId)) return { ok: false, code: "exists" };

    const [date, posting, capital] = await Promise.all([
      getOpeningDate(supabase, companyId),
      supabase.from("posting_accounts").select("purpose, account_id").eq("company_id", companyId),
      supabase.from("accounts").select("id").eq("company_id", companyId).eq("code", CAPITAL_ACCOUNT_CODE).maybeSingle(),
    ]);
    if (!date) return { ok: false, code: "KX005" };
    if (posting.error || capital.error || !capital.data) return { ok: false, code: "failed" };

    const byPurpose = new Map((posting.data as { purpose: string; account_id: string }[]).map((row) => [row.purpose, row.account_id]));
    const ids = {} as Record<OpeningPurpose | "capital", string>;
    for (const purpose of ["bank", "cash", "receivables", "payables"] as const) {
      const id = byPurpose.get(purpose);
      if (!id) return { ok: false, code: "failed" };
      ids[purpose] = id;
    }
    ids.capital = capital.data.id;

    const built = buildOpeningLines(amounts, ids);
    if (!built.ok) return built;

    const saved = await saveDraft({ id: null, companyId, entryDate: date, description, source: "opening", partnerId: null, categoryId: null, documentId: null, lines: built.data });
    if (!saved.ok) return saved;
    const posted = await postDraft({ draftId: saved.data.draftId });
    if (!posted.ok) {
      await rejectDraft({ draftId: saved.data.draftId });
      return posted;
    }
    revalidatePath("/opening-balances");
    return posted;
  } catch (error) {
    // Only the error's name reaches the log, never an amount.
    console.error("opening balances failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
