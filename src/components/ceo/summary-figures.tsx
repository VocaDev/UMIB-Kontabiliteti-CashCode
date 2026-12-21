import { MONEY_FORMAT } from "../../lib/money";
import { periodKey, type AccountingPeriod } from "../../modules/periods/calendar";

const zero = BigInt(0);
const abs = (value: bigint) => value < zero ? -value : value;

export function percentChange(current: bigint, previous: bigint, lang: "sq" | "en", profit = false) {
  if (previous === zero || (profit && (previous < zero || current < zero))) return null;
  const delta = current - previous;
  const denominator = abs(previous);
  const tenths = (abs(delta) * BigInt(1000) + denominator / BigInt(2)) / denominator;
  const sign = delta < zero ? MONEY_FORMAT.minus : "+";
  const decimal = lang === "sq" ? "," : ".";
  return `${sign}${tenths / BigInt(10)}${decimal}${tenths % BigInt(10)}%`;
}

export function checkedThrough(period: AccountingPeriod, periods: AccountingPeriod[]) {
  const earlier = periods.filter((row) => periodKey(row) < periodKey(period))
    .sort((a, b) => periodKey(a).localeCompare(periodKey(b)));
  let checked: AccountingPeriod | undefined;
  for (const candidate of earlier) {
    if (candidate.status === "open") break;
    checked = candidate;
  }
  return checked;
}
