import { toCents, fromCents } from "../../lib/money";

export const RATE_CODES = ["standard", "reduced", "zero", "exempt"] as const;
export type RateCode = typeof RATE_CODES[number];
export type RateRow = { code: string; rate: string; valid_from: string; valid_to: string | null };
const zero = BigInt(0);
const full = BigInt(10000);
const amountPattern = /^\d{1,16}(\.\d{1,2})?$/;
export type ZInput = { date: string; cash: string; card: string; sales: { rate_code: RateCode | null; gross: string }[]; revenueId: string };

export function zPreview(input: ZInput, registered: boolean, rates: RateRow[]) {
  if (!amountPattern.test(input.cash) || !amountPattern.test(input.card) || !input.sales.length) return null;
  const seen = new Set<RateCode | null>();
  const rows: { rate_code: RateCode | null; gross: bigint; net: bigint; vat: bigint }[] = [];
  for (const sale of input.sales) {
    if (!amountPattern.test(sale.gross) || seen.has(sale.rate_code) || registered !== (sale.rate_code !== null)) return null;
    seen.add(sale.rate_code);
    const gross = toCents(sale.gross);
    if (gross <= zero) return null;
    const rate = sale.rate_code === null ? zero : rates
      .filter((r) => r.code === sale.rate_code && r.valid_from <= input.date && (r.valid_to === null || r.valid_to >= input.date))
      .sort((a, b) => b.valid_from.localeCompare(a.valid_from))[0]?.rate;
    if (rate === undefined) return null;
    const hundredths = typeof rate === "bigint" ? rate : toCents(rate);
    const denominator = full + hundredths;
    const vat = (gross * hundredths * BigInt(2) + denominator) / (denominator * BigInt(2));
    rows.push({ rate_code: sale.rate_code, gross, net: gross - vat, vat });
  }
  const gross = rows.reduce((sum, row) => sum + row.gross, zero);
  const cash = toCents(input.cash), card = toCents(input.card);
  const net = rows.reduce((sum,row) => sum+row.net, zero), vat = gross - net;
  return { cash, card, gross, net, vat, rows, balanced: cash + card === gross && gross <= BigInt("999999999999999999") };
}
export const normalized = (value: string | null) => value === null ? "0.00" : fromCents(toCents(value));

/** A Z report as the AI read it. `gross` is by rate code, or by "none" when the company isn't registered for VAT. */
export type ReadZ = { date: string; documentId: string; gross: Record<string, string> };

/**
 * The sales per VAT rate, under the code that has that rate on the day. A rate that no code has, or that two codes
 * share (0%), and an amount that isn't plain stay empty, so the person fills them in.
 */
export function readTotals(totals: unknown, total: unknown, date: string, registered: boolean, rates: RateRow[]): Record<string, string> {
  const plain = (value: unknown): value is string => typeof value === "string" && amountPattern.test(value) && toCents(value) > zero;
  if (!registered) return plain(total) ? { none: fromCents(toCents(total)) } : {};
  const found: Record<string, string> = {};
  for (const row of Array.isArray(totals) ? totals as { vat_rate?: unknown; gross?: unknown }[] : []) {
    const rate = String(row?.vat_rate ?? "");
    if (!amountPattern.test(rate) || !plain(row.gross)) continue;
    const codes = rates.filter((r) => r.valid_from <= date && (r.valid_to === null || r.valid_to >= date) && toCents(r.rate) === toCents(rate));
    if (codes.length === 1 && !found[codes[0].code]) found[codes[0].code] = fromCents(toCents(row.gross));
  }
  return found;
}
