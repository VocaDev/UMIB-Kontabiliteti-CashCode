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

/** The ids "Mirato të sigurtat" sends: only the safe drafts with lines, of one client or of all. */
export function safeIds(clients: ApprovalClient[], clientId?: string): string[] {
  return clients
    .filter((client) => !clientId || client.id === clientId)
    .flatMap((client) => client.drafts.filter((draft) => draft.grp === "safe" && draft.hasLines).map((draft) => draft.id));
}
