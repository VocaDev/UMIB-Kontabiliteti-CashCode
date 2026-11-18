// The core of the posting action, without Next.js, so it can be tested with a fake database client.
import { errorCodeOf, type LedgerErrorCode } from "./errors";
import type { EntryInput } from "./schema";

/** The one method of the Supabase client the posting needs. */
export type Rpc = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }> };

export type PostResult = { ok: true; entryId: string } | { ok: false; code: LedgerErrorCode };

/**
 * Posts a manual entry through post_entry, as the signed-in user. Until the drafts of #108 are in
 * (saveDraft and postDraft, #116), this is the direct door.
 */
export async function postManualEntry(supabase: Rpc, input: EntryInput): Promise<PostResult> {
  const { data, error } = await supabase.rpc("post_entry", {
    p_company_id: input.companyId,
    p_entry_date: input.entryDate,
    p_description: input.description,
    p_lines: input.lines.map((l) => ({ account_id: l.accountId, debit: l.debit, credit: l.credit })),
    p_source: "manual",
    p_source_id: input.sourceId,
  });
  if (error) return { ok: false, code: errorCodeOf(error) };
  return typeof data === "string" ? { ok: true, entryId: data } : { ok: false, code: "unknown" };
}

/** verify_chain: the first broken seq, or null when every hash matches. */
export async function verifyBooks(supabase: Rpc, companyId: string): Promise<{ ok: true; brokenAt: number | null } | { ok: false; code: LedgerErrorCode }> {
  const { data, error } = await supabase.rpc("verify_chain", { p_company_id: companyId });
  if (error) return { ok: false, code: errorCodeOf(error) };
  return { ok: true, brokenAt: data === null || data === undefined ? null : Number(data) };
}
