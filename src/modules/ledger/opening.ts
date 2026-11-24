// The opening balances (#121): what the business has and owes on the first day of its books.
// Pure logic, so it can be tested. The owner types four totals; the balancing side goes to capital (3010).
// Amounts are strings ("5000.00") and become integer cents here, never a float.
import { fromCents, sumCents, toCents } from "../../lib/money";
import { errorMessageKey, type LedgerErrorCode } from "./errors";
import type { DraftLineInput } from "./schema";

/** The account of the chart that takes the difference between what the business has and what it owes. */
export const CAPITAL_ACCOUNT_CODE = "3010";

/** Debit: bank, cash, receivables (what the business has). Credit: payables (what it owes). */
export const OPENING_PURPOSES = ["bank", "cash", "receivables", "payables"] as const;
export type OpeningPurpose = (typeof OPENING_PURPOSES)[number];
const CREDIT_PURPOSES: readonly OpeningPurpose[] = ["payables"];

/** What the form sends: an amount per purpose, or null / "" for "nothing". */
export type OpeningAmounts = Partial<Record<OpeningPurpose, string | null>>;
/** The account id behind each purpose, plus the capital account. */
export type OpeningAccounts = Record<OpeningPurpose | "capital", string>;

export type OpeningInput = { companyId: string; description: string; amounts: Record<OpeningPurpose, bigint> };

export type OpeningErrorCode = LedgerErrorCode | "exists" | "noAmounts";
export type OpeningResult<T> = { ok: true; data: T } | { ok: false; code: OpeningErrorCode };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ZERO = BigInt(0);

/** Reads the form: a company id, a description and four amounts in cents. Anything that is not an amount is KX007. */
export function parseOpening(input: unknown): OpeningResult<OpeningInput> {
  if (!isObject(input) || typeof input.companyId !== "string" || !UUID.test(input.companyId)) return { ok: false, code: "invalid" };
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (!description || description.length > 500) return { ok: false, code: "invalid" };
  const raw = isObject(input.amounts) ? input.amounts : {};

  const amounts = {} as Record<OpeningPurpose, bigint>;
  for (const purpose of OPENING_PURPOSES) {
    const value = raw[purpose];
    if (value == null || value === "") {
      amounts[purpose] = ZERO;
    } else if (typeof value === "string" && AMOUNT.test(value.trim())) {
      amounts[purpose] = toCents(value.trim());
    } else {
      return { ok: false, code: "KX007" };
    }
  }
  return { ok: true, data: { companyId: input.companyId.toLowerCase(), description, amounts } };
}

/** What the capital line will be: what the business has minus what it owes. Positive: credit capital. Negative: debit capital. */
export function capitalCents(amounts: Record<OpeningPurpose, bigint>): bigint {
  return OPENING_PURPOSES.reduce((net, purpose) => (CREDIT_PURPOSES.includes(purpose) ? net - amounts[purpose] : net + amounts[purpose]), ZERO);
}

const line = (accountId: string, debit: bigint, credit: bigint): DraftLineInput => ({
  accountId, partnerId: null, debit: fromCents(debit), credit: fromCents(credit), description: null, vatCodeId: null, vatRole: null,
});

/**
 * One draft's lines, balanced by construction: each amount goes to its own side, and capital takes the difference.
 * Example: bank 5 000 + cash 500 gives debit bank 5 000, debit cash 500, credit capital 5 500.
 * Nothing above zero is refused ("noAmounts"): an opening entry of zeros says nothing.
 */
export function buildOpeningLines(amounts: Record<OpeningPurpose, bigint>, accounts: OpeningAccounts): OpeningResult<DraftLineInput[]> {
  if (OPENING_PURPOSES.every((purpose) => amounts[purpose] <= ZERO)) return { ok: false, code: "noAmounts" };

  const lines: DraftLineInput[] = [];
  for (const purpose of OPENING_PURPOSES) {
    const cents = amounts[purpose];
    if (cents <= ZERO) continue;
    lines.push(CREDIT_PURPOSES.includes(purpose) ? line(accounts[purpose], ZERO, cents) : line(accounts[purpose], cents, ZERO));
  }
  const capital = capitalCents(amounts);
  if (capital > ZERO) lines.push(line(accounts.capital, ZERO, capital));
  if (capital < ZERO) lines.push(line(accounts.capital, -capital, ZERO));

  // The same check as the database, so a bug here shows before the database is called.
  const balanced = sumCents(lines.map((l) => l.debit)) === sumCents(lines.map((l) => l.credit));
  return balanced && lines.length >= 2 ? { ok: true, data: lines } : { ok: false, code: "KX001" };
}

/** The key of the message for a code: the two new ones are "opening.error.*", the rest are the ledger's. */
export function openingErrorKey(code: OpeningErrorCode) {
  return code === "exists" || code === "noAmounts" ? (`opening.error.${code}` as const) : errorMessageKey(code);
}
