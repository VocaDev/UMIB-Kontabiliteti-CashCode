// Për miratim (#181): every waiting AI draft of every client the freelance accountant keeps the books
// for, grouped by client and then by safe / needs a decision / ask the owner. Read as the user, so row
// security only returns companies the user belongs to; the query also asks only for the clients where
// the user is admin or accountant, so an owner's company never shows here.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import type { CompanyContext } from "../tenancy/queries";
import { DRAFT_SELECT, parseCheck, toCard, type DraftRow } from "./supabase-store";
import type { ApprovalClient } from "./approval-groups";

export { groupDrafts, isBulkSafe, safeIds, type ApprovalClient } from "./approval-groups";

/** How many drafts the page reads at most, oldest first: what waits longest comes first. */
export const QUEUE_LIMIT = 200;

type Member = Pick<CompanyContext, "company" | "role">;
const keeps = (m: Member) => m.role === "admin" || m.role === "accountant";

/** The clients with at least one waiting draft, in the order of the client list, with their drafts. */
export async function getApprovalQueue(db: CompanyContext["db"], memberships: Member[]): Promise<ApprovalClient[]> {
  const clients = memberships.filter(keeps).map((m) => m.company);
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
  // draft_check runs as the user too: the warnings and "Pse?" of each draft. One that fails doesn't
  // break the page for every client: that draft shows without its check and stays out of bulk approval.
  const cards = await Promise.all(rows.map(async (row) => {
    const check = await db.rpc("draft_check", { p_draft_id: row.id });
    return check.error ? { ...toCard(row), checkFailed: true as const } : toCard(row, parseCheck(check.data));
  }));
  return clients
    .map((c) => ({ id: c.id, name: c.name, color: c.color ?? "var(--link)", drafts: cards.filter((card) => card.companyId === c.id) }))
    .filter((client) => client.drafts.length > 0);
}

/** The clients the filter offers: every company where the user is admin or accountant, drafts or not. */
export const approvalClients = (memberships: Member[]) =>
  memberships.filter(keeps).map(({ company }) => ({ id: company.id, name: company.name }));
