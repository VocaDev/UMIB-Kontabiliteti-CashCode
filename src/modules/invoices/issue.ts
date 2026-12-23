// "Lësho faturë" (#157, B11): a minimal sales invoice. The input checks, the VAT choices and the totals.
// Pure, so the browser may import it and the tests need no database. post_invoice decides in the end:
// it recomputes every line, numbers the invoice SH-YYYY-NNNN and posts it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { parseDateInput } from "../../components/ui/postingDate";
import { fromCents, toCents } from "../../lib/money";

/** The VAT choices of the minimal form. "0%" is exempt, like "Jo" on the plain form (out_exempt). */
export const ISSUE_RATE_CODES = ["standard", "reduced", "exempt"] as const;
export type IssueRateCode = (typeof ISSUE_RATE_CODES)[number];

/** `price` is for one unit, without VAT. The line's net is quantity × price, rounded to the cent. */
export type IssueLine = { description: string; quantity: string; price: string; rateCode: IssueRateCode | null };
export type IssueInput = {
  companyId: string;
  /** Made once per form by the screen: the draft's placeholder number, so a retry finds the same draft. */
  requestId: string;
  customerId: string;
  categoryId: string;
  issueDate: string;
  dueDate: string | null;
  lines: IssueLine[];
};

export type IssueErrorCode = "invalid" | "customer" | "lines" | "dueDate" | "KX007";
export const MAX_LINES = 20;

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const AMOUNT = /^\d{1,16}(\.\d{1,2})?$/;
const QUANTITY = /^\d{1,9}(?:[.,]\d{1,3})?$/;
const HALF_UNIT = BigInt(500);
const UNIT = BigInt(1000);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null);
const date = (v: unknown) => (typeof v === "string" ? parseDateInput(v) : null);

/** A quantity in thousandths ("2,5" is 2500), or null. The database keeps three decimals. */
export function toThousandths(value: string): bigint | null {
  const text = value.trim();
  if (!QUANTITY.test(text)) return null;
  const [whole, part = ""] = text.replace(",", ".").split(".");
  const amount = BigInt(whole) * UNIT + BigInt(part.padEnd(3, "0"));
  return amount > BigInt(0) ? amount : null;
}

/** Quantity × price in cents, half up, as post_invoice rounds it. */
export const lineNet = (quantity: bigint, price: bigint) => (quantity * price + HALF_UNIT) / UNIT;

export function parseIssue(input: unknown): { ok: true; data: IssueInput } | { ok: false; code: IssueErrorCode } {
  if (!isObject(input)) return { ok: false, code: "invalid" };
  const companyId = uuid(input.companyId);
  const requestId = uuid(input.requestId);
  const categoryId = uuid(input.categoryId);
  const issueDate = date(input.issueDate);
  if (!companyId || !requestId || !categoryId || !issueDate) return { ok: false, code: "invalid" };
  const customerId = uuid(input.customerId);
  if (!customerId) return { ok: false, code: "customer" };
  const dueDate = input.dueDate == null || input.dueDate === "" ? null : date(input.dueDate);
  if (dueDate === null && input.dueDate != null && input.dueDate !== "") return { ok: false, code: "dueDate" };
  if (dueDate && dueDate < issueDate) return { ok: false, code: "dueDate" };
  if (!Array.isArray(input.lines) || input.lines.length === 0 || input.lines.length > MAX_LINES) return { ok: false, code: "lines" };

  const lines: IssueLine[] = [];
  for (const raw of input.lines) {
    if (!isObject(raw)) return { ok: false, code: "lines" };
    const description = typeof raw.description === "string" ? raw.description.trim() : "";
    const rateCode = raw.rateCode == null ? null : ISSUE_RATE_CODES.find((c) => c === raw.rateCode);
    if (!description || description.length > 500 || rateCode === undefined) return { ok: false, code: "lines" };
    const quantity = toThousandths(typeof raw.quantity === "string" ? raw.quantity : "");
    if (quantity === null) return { ok: false, code: "lines" };
    const price = typeof raw.price === "string" ? raw.price.trim() : "";
    if (!AMOUNT.test(price) || lineNet(quantity, toCents(price)) <= BigInt(0)) return { ok: false, code: "KX007" };
    lines.push({ description, quantity: `${quantity / UNIT}.${String(quantity % UNIT).padStart(3, "0")}`, price: fromCents(toCents(price)), rateCode });
  }
  return { ok: true, data: { companyId, requestId, customerId, categoryId, issueDate, dueDate, lines } };
}

const FULL = BigInt(10000); // 100 % in hundredths of a percent

/**
 * The totals as post_invoice will post them: per line, VAT = net × rate, rounded to the cent, half up.
 * `rates` maps a rate code to hundredths of a percent (18 % is 1800); a missing code is no VAT.
 */
export function issueTotals(lines: { quantity: string; price: string; rateCode: string | null }[], rates: Map<string, bigint>) {
  let net = BigInt(0);
  let vat = BigInt(0);
  const perLine = lines.map((line) => {
    const n = lineNet(toThousandths(line.quantity) ?? BigInt(0), toCents(line.price));
    const rate = line.rateCode ? rates.get(line.rateCode) ?? BigInt(0) : BigInt(0);
    const v = (n * rate * BigInt(2) + FULL) / (FULL * BigInt(2));
    net += n;
    vat += v;
    return { net: n, vat: v };
  });
  return { lines: perLine, net, vat, gross: net + vat };
}
