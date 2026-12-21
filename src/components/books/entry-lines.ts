// "Regjistrim i ri" (#226): the form's lines as a draft, and posting it once, through the same doors as
// every other form: saveDraft, then postDraft (post_draft → ledger_post_entry).
// Pure, so the tests need no browser. Relative imports, so vitest can load this file (it has no "@/" alias).
import { sumCents } from "../../lib/money";
import type { ActionResult, LedgerErrorCode } from "../../modules/ledger/errors";

/**
 * One line of the form: money stays the decimal text the money field gives, never a float.
 * vat is what was chosen for the line: a VAT code's id, PAYMENT or NO_VAT. Without it, the line is as the entry says.
 */
export type EntryLine = { key: number; account: string; debit: string | null; credit: string | null; vat?: string };

/** The VAT of a VAT-registered company's form (#385); null without VAT. */
export type EntryVat = {
  /** The posting accounts of TVSH e zbritshme (4710) and TVSH e pagueshme (4720). */
  input: string | null;
  output: string | null;
  codes: { id: string; side: "input" | "output"; label: string }[];
};

/** The choice on a VAT account's line that settles or pays VAT: it has no code, and the database checks the entry. */
export const PAYMENT = "payment";
/** The choice on a line beside a VAT line that isn't part of its taxable amount. */
export const NO_VAT = "none";

export type LineVat =
  /** A line on 4710 or 4720. codeId is null until it is chosen, or for a payment. */
  | { kind: "tax"; side: "input" | "output"; codeId: string | null; payment: boolean }
  /** A line on the same side as a VAT line, so its taxable amount. codeId is null with two codes to choose from. */
  | { kind: "base"; codeIds: string[]; codeId: string | null; none: boolean };

const debitSide = (l: EntryLine) => (l.debit ? true : l.credit ? false : null);

/**
 * What VAT each line carries. The books need the taxable amount and the VAT under one code, so the lines on the same
 * side as a VAT line (the income of a sale, the expense of a purchase) are its taxable amount. With one code in the
 * entry that needs no question; with two (18% and 8%), or for a line without VAT, the person says so.
 */
export function lineVats(lines: EntryLine[], vat: EntryVat | null): (LineVat | null)[] {
  if (!vat) return lines.map(() => null);
  const side = (l: EntryLine) => (l.account && l.account === vat.input ? "input" : l.account && l.account === vat.output ? "output" : null);
  const codeOf = (l: EntryLine) => (vat.codes.some((c) => c.id === l.vat && c.side === side(l)) ? l.vat! : null);
  return lines.map((line) => {
    const own = side(line);
    if (own) return { kind: "tax", side: own, codeId: codeOf(line), payment: line.vat === PAYMENT };
    if (!line.account || debitSide(line) === null) return null;
    const codeIds = [...new Set(lines.filter((l) => side(l) && debitSide(l) === debitSide(line)).map(codeOf).filter((id) => id !== null))];
    if (!codeIds.length) return null;
    const none = line.vat === NO_VAT;
    const chosen = codeIds.find((id) => id === line.vat) ?? (codeIds.length === 1 ? codeIds[0] : null);
    return { kind: "base", codeIds, codeId: none ? null : chosen, none };
  });
}

export type VatNeed = "code" | "base" | "supplier";

/** What the VAT of the entry still needs before it can be posted. A purchase needs its supplier: the purchase book asks for the NUI. */
export function vatNeed(lines: EntryLine[], vat: EntryVat | null, partnerId: string | null): VatNeed | null {
  const vats = lineVats(lines, vat);
  if (vats.some((v) => v?.kind === "tax" && !v.codeId && !v.payment)) return "code";
  const bases = vats.filter((v) => v?.kind === "base");
  if (bases.some((v) => !v.codeId && !v.none)) return "base";
  const taxed = vats.flatMap((v) => (v?.kind === "tax" && v.codeId ? [v.codeId] : []));
  if (taxed.some((id) => !bases.some((v) => v.codeId === id))) return "base";
  return partnerSide(lines, vat) === "input" && !partnerId ? "supplier" : null;
}

/** Whose name the VAT book needs: the supplier of a purchase, the customer of a sale, or nobody's. */
export function partnerSide(lines: EntryLine[], vat: EntryVat | null): "input" | "output" | null {
  const sides = lineVats(lines, vat).flatMap((v) => (v?.kind === "tax" && v.codeId ? [v.side] : []));
  return sides.includes("input") ? "input" : (sides[0] ?? null);
}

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
export function toDraft(input: {
  draftId: string | null; companyId: string; entryDate: string; description: string; lines: EntryLine[];
  vat?: EntryVat | null; partnerId?: string | null;
}) {
  const lines = input.lines.filter((l) => l.account || l.debit || l.credit);
  const vats = lineVats(lines, input.vat ?? null);
  // The books read the partner from the entry's lines, so it is on every line, as the plain form does.
  const partnerId = (partnerSide(lines, input.vat ?? null) && input.partnerId) || null;
  return {
    id: input.draftId,
    companyId: input.companyId,
    entryDate: input.entryDate,
    description: input.description,
    source: "manual",
    partnerId,
    categoryId: null,
    documentId: null,
    lines: lines.map((l, i) => {
      const vatCodeId = vats[i]?.codeId ?? null;
      return {
        accountId: l.account, debit: l.debit ?? "0", credit: l.credit ?? "0",
        partnerId, description: null, vatCodeId, vatRole: vatCodeId ? vats[i]!.kind : null,
      };
    }),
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
