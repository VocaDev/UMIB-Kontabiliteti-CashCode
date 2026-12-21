// The questions about a draft and the owner's answers (#389): document requests that name the draft.
// Pure, so the tests and the browser can load it.

/** A document request of a draft, as the reads embed it. */
export type DraftRequestRow = {
  status: "open" | "fulfilled" | "cancelled"; note: string | null; answer: string | null; document_id: string | null; created_at: string;
};

export type DraftQuestion = {
  question: string;
  /** The owner's answer in words, or null. */
  answer: string | null;
  /** The document the owner sent as the answer, or null. */
  documentId: string | null;
  waiting: boolean;
};

/** For a select on entry_drafts. The constraint's name keeps the join unambiguous. */
export const DRAFT_REQUESTS = "requests:document_requests!document_requests_draft_fkey(status, note, answer, document_id, created_at)";

/** The questions of a draft, oldest first, without the cancelled ones. */
export function draftQuestions(rows: DraftRequestRow[] | null | undefined): DraftQuestion[] {
  return (rows ?? []).filter((row) => row.status !== "cancelled")
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((row) => ({ question: row.note ?? "", answer: row.answer, documentId: row.document_id, waiting: row.status === "open" }));
}

/**
 * The question of a draft that waits for the owner: the accountant's open one, else the AI's own (group
 * "ask_owner") until it is answered. null: nothing to answer. The same rule as answer_draft in the database.
 */
export function waitingQuestion(draft: { grp: string | null; question: string | null; description: string; requests?: DraftRequestRow[] | null }): string | null {
  const asked = draftQuestions(draft.requests);
  const open = asked.find((q) => q.waiting);
  if (open) return open.question;
  if (draft.grp !== "ask_owner" || asked.length) return null;
  return draft.question?.trim() || draft.description;
}
