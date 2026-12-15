// "Regjistrim i ri" (#226): the form's lines as a draft, and posting it once, through the same doors as
// every other form: saveDraft, then postDraft (post_draft → ledger_post_entry).
// Pure, so the tests need no browser. Relative imports, so vitest can load this file (it has no "@/" alias).
import { sumCents } from "../../lib/money";
import type { ActionResult, LedgerErrorCode } from "../../modules/ledger/errors";

/** One line of the form: money stays the decimal text the money field gives, never a float. */
export type EntryLine = { key: number; account: string; debit: string | null; credit: string | null };

export type EntryActions = {
  saveDraft: (input: unknown) => Promise<ActionResult<{ draftId: string }, LedgerErrorCode>>;
  postDraft: (input: unknown) => Promise<ActionResult<{ entryId: string }, LedgerErrorCode>>;
  rejectDraft: (input: unknown) => Promise<ActionResult<null, LedgerErrorCode>>;
};

export type PostResult = { ok: true; draftId: string; entryId: string } | { ok: false; code: LedgerErrorCode; draftId: string | null };

export function entryTotals(lines: EntryLine[]) {
  const debit = sumCents(lines.map((l) => l.debit ?? "0"));
  const credit = sumCents(lines.map((l) => l.credit ?? "0"));
  return { debit, credit, difference: debit - credit };
}

/** The draft saveDraft takes. A row with no account and no amount is an empty row, and is left out. */
export function toDraft(input: { draftId: string | null; companyId: string; entryDate: string; description: string; lines: EntryLine[] }) {
  return {
    id: input.draftId,
    companyId: input.companyId,
    entryDate: input.entryDate,
    description: input.description,
    source: "manual",
    partnerId: null,
    categoryId: null,
    documentId: null,
    lines: input.lines
      .filter((l) => l.account || l.debit || l.credit)
      .map((l) => ({
        accountId: l.account, debit: l.debit ?? "0", credit: l.credit ?? "0",
        partnerId: null, description: null, vatCodeId: null, vatRole: null,
      })),
  };
}

/**
 * Saves the draft, then posts it. When the database refuses the post (KX004 a sealed month, KX001…), the draft is
 * rejected, like the opening balances do, so no stale draft waits in "Për miratim" and blocks the month's close; the
 * next try saves a new one. When the answer is lost ("failed"), the draft id is kept: the retry saves the same draft,
 * and if the first post did go through, that save is KX010 (posted already), never a second entry.
 */
export async function saveAndPostEntry(draft: ReturnType<typeof toDraft>, actions: EntryActions): Promise<PostResult> {
  let id = draft.id;
  try {
    const saved = await actions.saveDraft({ ...draft, id });
    if (!saved.ok) return { ok: false, code: saved.code, draftId: id };
    id = saved.data.draftId;
    const posted = await actions.postDraft({ draftId: id });
    if (posted.ok) return { ok: true, draftId: id, entryId: posted.data.entryId };
    if (posted.code === "failed" || posted.code === "KX010") return { ok: false, code: posted.code, draftId: id };
    const rejected = await actions.rejectDraft({ draftId: id });
    return { ok: false, code: posted.code, draftId: rejected.ok ? null : id };
  } catch {
    // A lost connection, for example: a message next to the button, not the error page.
    return { ok: false, code: "failed", draftId: id };
  }
}
