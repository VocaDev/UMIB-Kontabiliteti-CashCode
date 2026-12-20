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
