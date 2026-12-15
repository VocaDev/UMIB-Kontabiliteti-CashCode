// Për miratim (#181): every waiting AI draft of every client the freelance accountant keeps the books
// for, grouped by client and then by safe / needs a decision / ask the owner. Read as the user, so row
// security only returns companies the user belongs to; the query also asks only for the clients where
// the user is admin or accountant, so an owner's company never shows here.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import type { CompanyContext } from "../tenancy/queries";
import { DRAFT_SELECT, parseCheck, toCard, type DraftRow } from "./supabase-store";
import type { ApprovalClient } from "./approval-groups";

export { groupDrafts, safeIds, type ApprovalClient } from "./approval-groups";

/** How many drafts the page reads at most, oldest first: what waits longest comes first. */
export const QUEUE_LIMIT = 200;

/** The clients with at least one waiting draft, in the order of the client list, with their drafts. */
type Member = Pick<CompanyContext, "company" | "role">;

export async function getApprovalQueue(db: CompanyContext["db"], memberships: Member[]): Promise<ApprovalClient[]> {
  const clients = memberships.filter((m) => m.role === "admin" || m.role === "accountant").map((m) => m.company);
  if (!clients.length) return [];
  const { data, error } = await db
    .from("entry_drafts")
    .select(DRAFT_SELECT)
    .in("company_id", clients.map((c) => c.id))
    .eq("status", "draft")
    .eq("source", "ai")
    .order("created_at", { ascending: true })
    .limit(QUEUE_LIMIT);
  if (error) throw new Error(`approval queue read failed (${error.code})`);
  const rows = (data ?? []) as unknown as DraftRow[];
  // draft_check runs as the user too: the warnings and "Pse?" of each draft.
  const cards = await Promise.all(rows.map(async (row) => {
    const check = await db.rpc("draft_check", { p_draft_id: row.id });
    if (check.error) throw new Error(`draft_check failed (${check.error.code})`);
    return toCard(row, parseCheck(check.data));
  }));
  return clients
    .map((c) => ({ id: c.id, name: c.name, color: c.color ?? "var(--link)", drafts: cards.filter((card) => card.companyId === c.id) }))
    .filter((client) => client.drafts.length > 0);
}
