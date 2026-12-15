// "Arkëto" (#156): the input checks of a collection, the status of an invoice and the refusal messages.
// Pure, so the browser may import it and the tests need no database. record_payment decides in the end.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { parseDateInput } from "../../components/ui/postingDate";
import { fromCents, toCents } from "../../lib/money";
import { errorMessageKey, type LedgerErrorCode } from "../ledger/errors";

export const PAYMENT_METHODS = ["bank", "cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentInput = {
  companyId: string;
  invoiceId: string;
  /** Made once per collection by the screen. The database refuses a second payment with the same id (KX010). */
  requestId: string;
  /** A database decimal string such as "120.00". */
  amount: string;
  /** ISO date. */
  paidOn: string;
  method: PaymentMethod;
};

/** Reasons this module finds. The rest are the codes of the ledger. */
const OWN_CODES = ["amount", "date", "tooMuch", "beforeIssue", "notOpen", "alreadyPaid", "companyChanged"] as const;
export type PaymentErrorCode = LedgerErrorCode | (typeof OWN_CODES)[number];
export type PaymentResult = { ok: true } | { ok: false; code: PaymentErrorCode };

const ZERO = BigInt(0);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export function parsePayment(input: unknown):
  { ok: true; data: PaymentInput } | { ok: false; code: "invalid" | "amount" | "date" } {
  if (typeof input !== "object" || input === null) return { ok: false, code: "invalid" };
  const { companyId, invoiceId, requestId, amount, paidOn, method } = input as Record<string, unknown>;
  const chosen = PAYMENT_METHODS.find((value) => value === method);
  if (!isId(companyId) || !isId(invoiceId) || !isId(requestId) || !chosen) return { ok: false, code: "invalid" };
  if (typeof amount !== "string" || !AMOUNT.test(amount) || toCents(amount) <= ZERO) return { ok: false, code: "amount" };
  const date = typeof paidOn === "string" ? parseDateInput(paidOn) : null;
  if (!date) return { ok: false, code: "date" };
  return { ok: true, data: { companyId, invoiceId, requestId, amount: fromCents(toCents(amount)), paidOn: date, method: chosen } };
}

/** record_payment answers KX007 for several things. The invoice, as read just before, says which one it was. */
export function explainRefusal(
  code: LedgerErrorCode, payment: { amount: string; paidOn: string }, invoice: { issueDate: string; amountOpen: bigint },
): PaymentErrorCode {
  if (code !== "KX007") return code;
  // Paid in full meanwhile, for example from another tab (#326, F20).
  if (invoice.amountOpen <= ZERO) return "alreadyPaid";
  if (payment.paidOn < invoice.issueDate) return "beforeIssue";
  return toCents(payment.amount) > invoice.amountOpen ? "tooMuch" : code;
}

const OWN_TEXT: readonly string[] = [...OWN_CODES, "KX003", "KX007", "KX010"];

/** The key of the message in sq.json and en.json. The ledger's own texts fit the other codes. */
export function paymentErrorKey(code: PaymentErrorCode) {
  return OWN_TEXT.includes(code)
    ? (`payment.error.${code as (typeof OWN_CODES)[number] | "KX003" | "KX007" | "KX010"}` as const)
    : errorMessageKey(code as LedgerErrorCode);
}

export type InvoiceStatus = "open" | "partlyPaid" | "paid";

export function invoiceStatus({ amountPaid, amountOpen }: { amountPaid: bigint; amountOpen: bigint }): InvoiceStatus {
  if (amountOpen <= ZERO) return "paid";
  return amountPaid > ZERO ? "partlyPaid" : "open";
}

/** "Me vonesë": what is still open after its due date, and how many customers owe it. */
export function overdue(invoices: { partnerId: string; dueDate: string | null; amountOpen: bigint }[], today: string) {
  const late = invoices.filter((row) => row.amountOpen > ZERO && row.dueDate !== null && row.dueDate < today);
  return {
    amount: late.reduce((sum, row) => sum + row.amountOpen, ZERO),
    customers: new Set(late.map((row) => row.partnerId)).size,
  };
}

export const todayInKosovo = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date());
