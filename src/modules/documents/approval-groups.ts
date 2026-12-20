// Për miratim (#181): the grouping and the ids of "Mirato të sigurtat", without any server code, so the
// page in the browser can use them too.
import type { DraftCard, DraftGroup } from "./types";

export type ApprovalClient = { id: string; name: string; color: string; drafts: DraftCard[] };

/** The drafts of one client, split into the three groups, each in the order read. */
export function groupDrafts(drafts: DraftCard[]): Record<DraftGroup, DraftCard[]> {
  const groups: Record<DraftGroup, DraftCard[]> = { safe: [], decide: [], ask_owner: [] };
  for (const draft of drafts) groups[draft.grp].push(draft);
  return groups;
}

/**
 * A safe draft "Mirato të sigurtat" may send: it has lines, draft_check ran, and it warned about nothing
 * (the same supplier and total posted already, a VAT rate that doesn't fit, an unusual amount...). One
 * with a warning is shown with the full card instead, so a person reads the warning and can say "Jo".
 */
export const isBulkSafe = (draft: DraftCard) =>
  draft.grp === "safe" && draft.hasLines && !draft.checkFailed && draft.warnings.length === 0;

/** The ids "Mirato të sigurtat" sends, of one client or of all. */
export function safeIds(clients: ApprovalClient[], clientId?: string): string[] {
  return clients
    .filter((client) => !clientId || client.id === clientId)
    .flatMap((client) => client.drafts.filter(isBulkSafe).map((draft) => draft.id));
}

const LEDGER_CODES = /^KX0(0[1-9]|1[0-3])$/;

/**
 * Why approve_drafts left a draft out, as a message key: the ledger's own texts (KX004 a sealed month,
 * KX006 not your client...), KX014 not safe any more, "rejected" said "Jo" meanwhile, else a general one.
 */
export function notPostedKey(code: string) {
  if (LEDGER_CODES.test(code)) return `ledger.error.${code}` as `ledger.error.KX001`;
  if (code === "KX014") return "approve.error.KX014" as const;
  if (code === "rejected") return "approve.error.rejected" as const;
  return "approve.error.failed" as const;
}

/**
 * The client the filter stays on: any client of the user, also once it has nothing left to approve, so
 * approving its last draft never turns the page into every client's list (where one more click would
 * approve other clients' drafts). An id that isn't the user's client shows all of them.
 */
export const pickClient = (options: { id: string }[], clientId: string | undefined) =>
  options.some((client) => client.id === clientId) ? clientId : undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A link on Për miratim that keeps the client filter: the list, or one draft opened from it, so
 * "Kthehu te Për miratim" comes back to the same client and never to every client's list. A client
 * value that isn't an id is dropped.
 */
export function approveHref(clientId?: string, draftId?: string) {
  const path = draftId ? `/approve/${draftId}` : "/approve";
  return clientId && UUID.test(clientId) ? `${path}?client=${clientId}` : path;
}
