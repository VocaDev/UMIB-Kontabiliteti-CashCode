// The core of the ledger actions, without Next.js, so it can be tested with a fake database client.
import { fromDbError, type LedgerErrorCode } from "./errors";

/** The one method of the Supabase client the actions need. */
export type Rpc = { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }> };

/** verify_chain: the first broken seq, or null when every hash matches. */
export async function verifyBooks(supabase: Rpc, companyId: string): Promise<{ ok: true; brokenAt: number | null } | { ok: false; code: LedgerErrorCode }> {
  const { data, error } = await supabase.rpc("verify_chain", { p_company_id: companyId });
  if (error) return { ok: false, code: fromDbError(error) };
  return { ok: true, brokenAt: data === null || data === undefined ? null : Number(data) };
}
