// "Ende s'e kam paguar" (#157, part C): a supplier bill that is paid later.
// It is saved as a purchase invoice and posted by post_invoice (#155), and "Paguaj" calls record_payment.
// The owner types the amount without VAT, as on the supplier's bill: post_invoice computes the VAT
// from the net, so the total shown here is the total that is posted.
import { parseDateInput } from "../../components/ui/postingDate";
import { fromCents, toCents } from "../../lib/money";
import type { Parsed } from "./schema";

export type UnpaidBillInput = {
  companyId: string;
  categoryId: string;
  partnerId: string;
  /** The supplier's bill number. A purchase keeps it (unique per supplier). */
  number: string;
  issueDate: string;
  /** Without VAT, "84.75". */
  net: string;
  /** One of the plain VAT choices (vat_codes.id), or null for none. */
  vatCodeId: string | null;
  description: string;
};

export type BillMethod = "cash" | "bank";
export type BillPaymentInput = { companyId: string; invoiceId: string; method: BillMethod; paidOn: string; requestId: string };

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
  if (!companyId || !categoryId || !partnerId || vatCodeId === undefined || !number || !description || !issueDate) return bad;
  const raw = typeof input.net === "string" ? input.net.trim() : "";
  if (!AMOUNT.test(raw) || toCents(raw) <= BigInt(0)) return { ok: false, code: "KX007" };
  return { ok: true, data: { companyId, categoryId, partnerId, number, issueDate, net: fromCents(toCents(raw)), vatCodeId, description } };
}

export function parseBillPayment(input: unknown): Parsed<BillPaymentInput> {
  if (!isObject(input)) return bad;
  const companyId = uuid(input.companyId);
  const invoiceId = uuid(input.invoiceId);
  const requestId = uuid(input.requestId);
  const paidOn = date(input.paidOn);
  const method = input.method === "cash" || input.method === "bank" ? input.method : null;
  return companyId && invoiceId && requestId && paidOn && method ? { ok: true, data: { companyId, invoiceId, method, paidOn, requestId } } : bad;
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
