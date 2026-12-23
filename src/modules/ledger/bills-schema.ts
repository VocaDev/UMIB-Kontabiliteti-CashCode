// "Ende s'e kam paguar" (#157, part C): a supplier bill that is paid later.
// It is saved as a purchase invoice and posted by post_invoice (#155), and "Paguaj" calls record_payment.
// The owner types the total with VAT, as for a bill paid now, so the field never changes meaning (B38).
// post_invoice computes the VAT from the net, so splitGross finds the net whose VAT gives back exactly
// that total, and the form shows net, VAT and total before posting.
import { parseDateInput } from "../../components/ui/postingDate";
import { fromCents, toCents } from "../../lib/money";
import { isRentDecision, type RentDecision } from "./rent-schema";
import type { Parsed } from "./schema";

export type UnpaidBillInput = {
  companyId: string;
  categoryId: string;
  partnerId: string;
  /** The supplier's bill number. A purchase keeps it (unique per supplier). */
  number: string;
  issueDate: string;
  /** The total with VAT, "118.00", as on the bill. */
  gross: string;
  /** One of the plain VAT choices (vat_codes.id), or null for none. */
  vatCodeId: string | null;
  description: string;
  /** The document the bill is typed from (#389). */
  documentId?: string | null;
  /** Only for rent (#392), as on the plain form. */
  rentTax?: RentDecision;
};

export type BillMethod = "cash" | "bank";
export type BillPaymentInput = { companyId: string; invoiceId: string; amount: string; method: BillMethod; paidOn: string; requestId: string };
/** "Paguaj" for what a supplier is owed without an open invoice (#214). partnerId null: the "Pa furnitor" amount. */
export type BalancePaymentInput = {
  companyId: string; partnerId: string | null; amount: string; method: BillMethod; paidOn: string; requestId: string;
};

const bad = { ok: false, code: "invalid" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const MAX_NUMBER = 40;
const MAX_TEXT = 500;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null);
const text = (v: unknown, max: number) => {
  const t = typeof v === "string" ? v.trim() : "";
  return t && t.length <= max ? t : null;
};
const date = (v: unknown) => (typeof v === "string" ? parseDateInput(v) : null);

export function parseUnpaidBill(input: unknown): Parsed<UnpaidBillInput> {
  if (!isObject(input)) return bad;
  const companyId = uuid(input.companyId);
  const categoryId = uuid(input.categoryId);
  const partnerId = uuid(input.partnerId);
  const vatCodeId = input.vatCodeId == null ? null : uuid(input.vatCodeId) ?? undefined;
  const number = text(input.number, MAX_NUMBER);
  const description = text(input.description, MAX_TEXT);
  const issueDate = date(input.issueDate);
  const documentId = input.documentId == null ? null : uuid(input.documentId) ?? undefined;
  if (!companyId || !categoryId || !partnerId || vatCodeId === undefined || documentId === undefined || !number || !description || !issueDate) return bad;
  if (input.rentTax != null && !isRentDecision(input.rentTax)) return bad;
  const raw = typeof input.gross === "string" ? input.gross.trim() : "";
  if (!AMOUNT.test(raw) || toCents(raw) <= BigInt(0)) return { ok: false, code: "KX007" };
  return { ok: true, data: { companyId, categoryId, partnerId, number, issueDate, gross: fromCents(toCents(raw)), vatCodeId, description, ...(documentId ? { documentId } : {}),
    ...(isRentDecision(input.rentTax) ? { rentTax: input.rentTax } : {}) } };
}

export function parseBillPayment(input: unknown): Parsed<BillPaymentInput> {
  if (!isObject(input)) return bad;
  const companyId = uuid(input.companyId);
  const invoiceId = uuid(input.invoiceId);
  const requestId = uuid(input.requestId);
  const paidOn = date(input.paidOn);
  const method = input.method === "cash" || input.method === "bank" ? input.method : null;
  if (!companyId || !invoiceId || !requestId || !paidOn || !method) return bad;
  const amount = typeof input.amount === "string" ? input.amount.trim() : "";
  if (!AMOUNT.test(amount) || toCents(amount) <= BigInt(0)) return { ok: false, code: "KX007" };
  return { ok: true, data: { companyId, invoiceId, amount: fromCents(toCents(amount)), method, paidOn, requestId } };
}

/** partnerId must be given: a supplier's id, or null for the "Pa furnitor" amount. The amount is above 0, at most 2 decimals. */
export function parseBalancePayment(input: unknown): Parsed<BalancePaymentInput> {
  if (!isObject(input)) return bad;
  const companyId = uuid(input.companyId);
  const partnerId = input.partnerId === null ? null : uuid(input.partnerId) ?? undefined;
  const requestId = uuid(input.requestId);
  const paidOn = date(input.paidOn);
  const method = input.method === "cash" || input.method === "bank" ? input.method : null;
  if (!companyId || partnerId === undefined || !requestId || !paidOn || !method) return bad;
  const raw = typeof input.amount === "string" ? input.amount.trim() : "";
  if (!AMOUNT.test(raw) || toCents(raw) <= BigInt(0)) return { ok: false, code: "KX007" };
  return { ok: true, data: { companyId, partnerId, amount: fromCents(toCents(raw)), method, paidOn, requestId } };
}

const FULL = BigInt(10000); // 100 % in hundredths of a percent

/**
 * The bill's VAT and total, as post_invoice computes them: VAT = net × rate, rounded to the cent, half up.
 * `rate` is in hundredths of a percent (18 % is 1800), or null for none.
 */
export function billTotals(netCents: bigint, rate: bigint | null) {
  const vat = rate ? (netCents * rate * BigInt(2) + FULL) / (FULL * BigInt(2)) : BigInt(0);
  return { net: netCents, vat, gross: netCents + vat };
}

/**
 * The net of a total with VAT, as post_invoice will post it: 118.00 at 18% is 100.00 + 18.00.
 * The VAT is rounded per bill, so a few totals can't be reached exactly (at 18%, about one in seven);
 * then `exact` is false and the totals are the nearest ones, so the form can say so instead of posting another total.
 */
export function splitGross(grossCents: bigint, rate: bigint | null) {
  if (!rate) return { ...billTotals(grossCents, null), exact: true };
  const near = (grossCents * FULL * BigInt(2) + FULL + rate) / ((FULL + rate) * BigInt(2));
  for (const net of [near, near - BigInt(1), near + BigInt(1)]) {
    const totals = billTotals(net, rate);
    if (totals.gross === grossCents) return { ...totals, exact: true };
  }
  return { ...billTotals(near, rate), exact: false };
}
