import { parseDateInput } from "../../components/ui/postingDate";
import { toCents } from "../../lib/money";

export const INVOICE_LINE_LIMIT = 100;
const ZERO = BigInt(0);
const THOUSAND = BigInt(1000);
const VAT_SCALE = BigInt(10000);
const MAX_AMOUNT = BigInt("999999999999999999");

export const isInvoiceId = (value: unknown): value is string =>
  typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

export const invoiceDate = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Belgrade", dateStyle: "short",
}).format(new Date());

export function quantityInThousandths(value: string): bigint {
  if (!/^\d{1,15}(?:[.,]\d{1,3})?$/.test(value)) return ZERO;
  const [whole, fraction = ""] = value.split(/[.,]/);
  return BigInt(whole) * THOUSAND + BigInt(fraction.padEnd(3, "0"));
}

type LineInput = { description: string; quantity: string; unitPrice: string | null; rateId: string };

export function lineAmounts(line: Pick<LineInput, "quantity" | "unitPrice">, rate: string | null) {
  const price = line.unitPrice && /^\d{1,14}\.\d{2}$/.test(line.unitPrice) ? toCents(line.unitPrice) : ZERO;
  // Round the line base to cents first, then round its VAT to cents, half up.
  const net = (quantityInThousandths(line.quantity) * price + THOUSAND / BigInt(2)) / THOUSAND;
  const vat = rate === null ? ZERO : (net * toCents(rate) + VAT_SCALE / BigInt(2)) / VAT_SCALE;
  return { net, vat };
}

export function invoiceTotals(lines: { net: bigint; vat: bigint }[]) {
  const net = lines.reduce((sum, line) => sum + line.net, ZERO);
  const vat = lines.reduce((sum, line) => sum + line.vat, ZERO);
  return { net, vat, gross: net + vat };
}

export function parseInvoice(input: unknown) {
  if (!input || typeof input !== "object") return { ok: false, code: "invalid" } as const;
  const raw = input as Record<string, unknown>;
  if (!isInvoiceId(raw.customerId)) return { ok: false, code: "customer" } as const;
  if (!isInvoiceId(raw.companyId) || !isInvoiceId(raw.requestId) || !isInvoiceId(raw.accountId)) {
    return { ok: false, code: "invalid" } as const;
  }
  const { issueDate } = raw;
  const dueDate = typeof raw.dueDate === "string" ? parseDateInput(raw.dueDate) : null;
  if (typeof issueDate !== "string" || parseDateInput(issueDate) !== issueDate ||
      !dueDate || dueDate.length !== 10 || dueDate < issueDate) {
    return { ok: false, code: "dueDate" } as const;
  }
  if (!Array.isArray(raw.lines) || !raw.lines.length || raw.lines.length > INVOICE_LINE_LIMIT) {
    return { ok: false, code: "lines" } as const;
  }
  const lines: LineInput[] = [];
  for (const row of raw.lines) {
    if (!row || typeof row !== "object" || typeof row.description !== "string" ||
        !row.description.trim() || row.description.length > 500 || typeof row.quantity !== "string" ||
        typeof row.unitPrice !== "string" || typeof row.rateId !== "string" ||
        (row.rateId !== "" && !isInvoiceId(row.rateId)) || lineAmounts(row, null).net <= ZERO) {
      return { ok: false, code: "lines" } as const;
    }
    lines.push({ description: row.description.trim(), quantity: row.quantity.replace(",", "."),
      unitPrice: row.unitPrice, rateId: row.rateId });
  }
  return { ok: true, data: { companyId: raw.companyId, requestId: raw.requestId,
    customerId: raw.customerId, accountId: raw.accountId, issueDate, dueDate, lines } } as const;
}

export const fitsInvoiceTotals = (totals: ReturnType<typeof invoiceTotals>) => totals.gross <= MAX_AMOUNT;
