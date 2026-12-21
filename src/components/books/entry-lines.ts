// "Regjistrim i ri" (#226): the form's lines as a draft, and posting it once, through the same door as
// the plain form: recordDraft (record_draft → save_draft and post_draft in one transaction, #388).
// Pure, so the tests need no browser. Relative imports, so vitest can load this file (it has no "@/" alias).
import { sumCents } from "../../lib/money";
import type { ActionResult, LedgerErrorCode } from "../../modules/ledger/errors";

/** One line of the form: money stays the decimal text the money field gives, never a float. */
export type EntryLine = { key: number; account: string; debit: string | null; credit: string | null };

export type EntryActions = { recordDraft: (input: unknown) => Promise<ActionResult<{ entryId: string }, LedgerErrorCode>> };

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
 * Saves and posts the entry in one step: a refused one (KX004 a sealed month, KX001…) leaves no draft, so nothing
 * blocks the month's close. The draft's id is the form's own and stays the same: when the answer is lost ("failed"),
 * the retry sends it again, and if the first try did post, that is KX010 (posted already), never a second entry.
 */
export async function recordEntry(draft: ReturnType<typeof toDraft>, actions: EntryActions): Promise<ActionResult<{ entryId: string }, LedgerErrorCode>> {
  try {
    return await actions.recordDraft(draft);
  } catch {
    // A lost connection, for example: a message next to the button, not the error page.
    return { ok: false, code: "failed" };
  }
}
