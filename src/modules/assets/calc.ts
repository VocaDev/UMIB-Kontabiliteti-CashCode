// The depreciation schedule (#216), the same as depreciation_schedule in 20261217120000_fixed_assets.sql, so the
// form can show an asset's plan while the cost is typed. The database computes again when a month is posted;
// this copy never posts. Exact: integer cents.
import { fromCents, toCents } from "../../lib/money";

export type DepreciationPlan = {
  months: number;
  /** The regular month: the cost / months, rounded down to the cent. */
  monthly: string;
  /** The last month takes the rest, so the months add up to the cost exactly. */
  last: string;
  /** YYYY-MM: the month after the purchase, and the month the plan ends. */
  firstMonth: string;
  lastMonth: string;
};

const DATE = /^(\d{4})-(\d{2})-\d{2}$/;

/** YYYY-MM, `add` months after the date's month. */
function monthAfter(date: string, add: number) {
  const m = DATE.exec(date);
  if (!m) throw new RangeError(`Invalid date: "${date}"`);
  const index = Number(m[1]) * 12 + Number(m[2]) - 1 + add;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Straight-line over years × 12 months, from the month after the purchase. */
export function depreciationPlan(cost: string | bigint, years: number, purchaseDate: string): DepreciationPlan {
  const c = toCents(cost);
  if (c <= BigInt(0)) throw new RangeError("The cost must be above zero");
  if (!Number.isInteger(years) || years < 1 || years > 50) throw new RangeError("The years must be 1 to 50");
  const months = years * 12;
  const n = BigInt(months);
  const monthly = c / n; // bigint division rounds down
  return {
    months, monthly: fromCents(monthly), last: fromCents(c - monthly * (n - BigInt(1))),
    firstMonth: monthAfter(purchaseDate, 1), lastMonth: monthAfter(purchaseDate, months),
  };
}
