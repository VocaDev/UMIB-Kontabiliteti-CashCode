// The VAT return on Muaji (#182): what vat_return_preview answers (#186), which of the four steps
// is next, the input of step 4, and the messages of file_vat_return's codes.
// Pure, so the browser may import it and the tests need no database. The database decides in the end.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { MessageKey } from "../../components/shell/messages";
import { toCents } from "../../lib/money";

const ZERO = BigInt(0);

/**
 * A problem that blocks filing: a domestic purchase whose supplier has no NUI (missing_supplier_nui), or an old
 * entry with VAT that has no VAT code, so no book shows it (missing_vat_code, #385).
 */
export type VatProblem = { problem: string; entryId: string; entryDate: string; documentNo: string; partnerName: string };

export type VatPreview = {
  periodId: string;
  /** Box 30, box 67 and box 30 − 67, as decimal strings ("12.20"). Below zero is VAT to carry forward. */
  salesVat: string;
  purchaseVat: string;
  vatDue: string;
  /** Box 68: the credit of the months declared before this one (#384). */
  creditBefore: string;
  /** Box 72: what is paid, the month's result after the credit. Never below zero. */
  toPay: string;
  /** Box 71: the credit that goes on to the next month. */
  creditLeft: string;
  /** "2026-10": the earlier month with VAT that isn't declared yet, so its credit isn't counted here. */
  creditWaitsFor: string | null;
  /** Every box of both books, by column name ("c30", "k1"…), as decimal strings. */
  sales: Record<string, string>;
  purchases: Record<string, string>;
  problems: VatProblem[];
  monthEnded: boolean;
  filed: boolean;
  ediRef: string | null;
  filedAt: string | null;
  ready: boolean;
};

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const MONTH = /^\d{4}-\d{2}$/;
const AMOUNT = /^-?\d{1,16}(\.\d{1,2})?$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
// #186 sends every amount as text with two decimals, never as a JSON number (a float).
const amount = (v: unknown) => (typeof v === "string" && AMOUNT.test(v) ? v : null);

/** Amounts come as text from the jsonb; a box that isn't an amount makes the whole answer unusable. */
function boxes(v: unknown): Record<string, string> | null {
  if (!isObject(v)) return null;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(v)) {
    const a = amount(value);
    if (a === null) return null;
    out[key] = a;
  }
  return out;
}

/** Reads vat_return_preview's jsonb. Returns null when it isn't the shape of #186's contract. */
export function parsePreview(raw: unknown): VatPreview | null {
  if (!isObject(raw) || typeof raw.period_id !== "string") return null;
  const sales = boxes(raw.sales);
  const purchases = boxes(raw.purchases);
  const salesVat = amount(raw.sales_vat);
  const purchaseVat = amount(raw.purchase_vat);
  const vatDue = amount(raw.vat_due);
  const creditBefore = amount(raw.credit_before);
  const toPay = amount(raw.to_pay);
  const creditLeft = amount(raw.credit_left);
  if (!sales || !purchases || salesVat === null || purchaseVat === null || vatDue === null || creditBefore === null || toPay === null
    || creditLeft === null || !Array.isArray(raw.problems)) return null;
  const problems = raw.problems.filter(isObject).map((p) => ({
    problem: String(p.problem ?? ""), entryId: String(p.entry_id ?? ""), entryDate: String(p.entry_date ?? ""),
    documentNo: String(p.document_no ?? ""), partnerName: String(p.partner_name ?? ""),
  }));
  return {
    periodId: raw.period_id, salesVat, purchaseVat, vatDue, creditBefore, toPay, creditLeft,
    creditWaitsFor: typeof raw.credit_waits_for === "string" && MONTH.test(raw.credit_waits_for) ? raw.credit_waits_for : null, sales, purchases, problems,
    monthEnded: raw.month_ended === true, filed: raw.filed === true,
    ediRef: typeof raw.edi_ref === "string" ? raw.edi_ref : null,
    filedAt: typeof raw.filed_at === "string" ? raw.filed_at : null,
    ready: raw.ready === true,
  };
}

/**
 * What is paid and what credit is left, from a month's result and the credit before it: boxes 72 and 71 of ATK's
 * form. The database counts it the same way (vat_credit_data); this is for a declared return read from vat_returns.
 */
export function settleVat(result: bigint, creditBefore: bigint) {
  const rest = result - creditBefore;
  return { toPay: rest > ZERO ? rest : ZERO, creditLeft: rest < ZERO ? -rest : ZERO };
}

/**
 * The step that is next, 1 to 4, or "filed". Step 1 holds while a problem is left. The month must have
 * ended before it can be filed, so until then the steps stop at 1 too. Steps 2 and 3 happen outside
 * Kontix (download the books, file on ATK's site), so the screen moves through them on the owner's word.
 */
export type VatStep = 1 | 2 | 3 | 4 | "filed";
export function firstStep(p: Pick<VatPreview, "filed" | "problems" | "monthEnded">): VatStep {
  if (p.filed) return "filed";
  return p.problems.length || !p.monthEnded ? 1 : 2;
}

/**
 * The step to show: the one the owner reached, unless the database now says otherwise. After saving,
 * the refreshed preview is filed, and a problem that appeared in the meantime sends the steps back to 1.
 */
export function currentStep(p: Pick<VatPreview, "filed" | "problems" | "monthEnded">, reached: VatStep): VatStep {
  const first = firstStep(p);
  return first === 2 && typeof reached === "number" && reached > 2 ? reached : first;
}

/** The boxes worth listing: the ones that aren't zero, in the books' column order. */
export const nonZero = (b: Record<string, string>) => Object.entries(b).filter(([, v]) => toCents(v) !== ZERO);

export const EDI_REF_MAX = 100;

export function parseFiling(input: unknown):
  { ok: true; data: { periodId: string; ediRef: string } } | { ok: false; code: "invalid" | "KX016" } {
  if (!isObject(input)) return { ok: false, code: "invalid" };
  const { periodId, ediRef } = input;
  if (typeof periodId !== "string" || !UUID.test(periodId)) return { ok: false, code: "invalid" };
  const trimmed = typeof ediRef === "string" ? ediRef.trim() : "";
  if (!trimmed) return { ok: false, code: "KX016" };
  if (trimmed.length > EDI_REF_MAX || trimmed.includes("\0")) return { ok: false, code: "invalid" };
  return { ok: true, data: { periodId, ediRef: trimmed } };
}

// file_vat_return's codes (#186).
const DB_CODES = ["KX006", "KX009", "KX010", "KX016", "KX017"] as const;
export type FilingErrorCode = (typeof DB_CODES)[number] | "signedOut" | "invalid" | "failed";

/** The database raises the code as the message. Anything else becomes "failed" and its text is not passed on. */
export function filingErrorCode(error: { message?: string }): FilingErrorCode {
  return DB_CODES.find((code) => code === error.message) ?? "failed";
}

export const FILING_ERROR_KEYS: Record<FilingErrorCode, MessageKey> = {
  KX006: "ledger.error.KX006",
  KX009: "business.vat.error.KX009",
  KX010: "business.vat.error.KX010",
  KX016: "business.vat.error.KX016",
  KX017: "errors.KX017",
  signedOut: "ledger.error.signedOut",
  invalid: "ledger.error.invalid",
  failed: "ledger.error.failed",
};
