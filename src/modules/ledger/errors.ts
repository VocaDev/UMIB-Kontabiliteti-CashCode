// The error codes of the ledger actions (notes/architecture.md, section 13).
// KX001 to KX013 and KX029 to KX034 come from the database. The others are raised by this module before the database is called.

export const DB_ERROR_CODES = [
  "KX001", "KX002", "KX003", "KX004", "KX005", "KX006", "KX007",
  "KX008", "KX009", "KX010", "KX011", "KX012", "KX013", "KX029", "KX030", "KX031", "KX032", "KX033", "KX034",
] as const;
export type DbErrorCode = (typeof DB_ERROR_CODES)[number];

/** Raised here: nobody is signed in, the input is not a draft, the VAT does not match the rate, a purchase with
 * deductible VAT has no supplier (#387), or anything unexpected. */
export const LOCAL_ERROR_CODES = ["signedOut", "invalid", "vat", "supplier", "failed"] as const;
export type LocalErrorCode = (typeof LOCAL_ERROR_CODES)[number];

export type LedgerErrorCode = DbErrorCode | LocalErrorCode;

/** C: the codes an action may return, the ledger's by default. */
export type ActionResult<T, C extends string = LedgerErrorCode> = { ok: true; data: T } | { ok: false; code: C };

/** The database refused the entry and wrote nothing. "failed" may be a lost answer, and KX010 is posted already. */
export const isFinalRefusal = (code: LedgerErrorCode) => code !== "failed" && code !== "KX010";

/** The key of the message in sq.json and en.json for a code. */
export function errorMessageKey(code: LedgerErrorCode) {
  return `ledger.error.${code}` as const;
}

const KX = /\bKX\d{3}\b/;

/**
 * The database raises `raise exception 'KX010'`, so the code is the message of the error.
 * Anything else (a network error, a missing function) becomes "failed" and its text is not passed on.
 */
export function fromDbError(error: { message?: string } | null | undefined): LedgerErrorCode {
  const found = KX.exec(error?.message ?? "")?.[0];
  return (DB_ERROR_CODES as readonly string[]).includes(found ?? "") ? (found as DbErrorCode) : "failed";
}
