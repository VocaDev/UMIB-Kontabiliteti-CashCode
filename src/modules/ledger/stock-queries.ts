// The goods for resale of a month (#392), from stock_month, read as the signed-in user.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { toCents } from "../../lib/money";
import type { PeriodContext } from "../periods/queries";

type DbRow = { last_day: string; book: string; sales: string; counted: string | null; sold: string | null; left_now: string; later_counted: boolean };
export type StockMonth = {
  lastDay: string;
  /** What there is to sell: the goods at the start and what was bought in the month, without VAT. */
  book: bigint;
  /** The product sales of the month, without VAT. */
  sales: bigint;
  /** The count that stands. */
  count: { left: bigint; sold: bigint } | null;
  /** The goods in the books at the end of the month. Not what was counted when something was posted after the count. */
  leftNow: bigint;
  laterCounted: boolean;
};

export async function getStockMonth({ db, period }: Pick<PeriodContext, "db" | "period">): Promise<StockMonth | null> {
  const { data, error } = await db.rpc("stock_month", { p_period_id: period.id })
    .select("last_day,book::text,sales::text,counted::text,sold::text,left_now::text,later_counted");
  if (error) throw error;
  const row = (data as unknown as DbRow[])[0];
  if (!row) return null;
  return {
    lastDay: row.last_day, book: toCents(row.book), sales: toCents(row.sales),
    count: row.counted === null || row.sold === null ? null : { left: toCents(row.counted), sold: toCents(row.sold) },
    leftNow: toCents(row.left_now), laterCounted: row.later_counted,
  };
}

/** Goods were sold and nobody counted what is left, so their cost is missing and the profit is too high. */
export const needsCount = (stock: StockMonth | null) => !!stock && !stock.count && stock.book > BigInt(0) && stock.sales > BigInt(0);
