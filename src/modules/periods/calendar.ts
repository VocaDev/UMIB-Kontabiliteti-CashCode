export type Period = { year: number; month: number };
export type AccountingPeriod = Period & { id: string; status: "open" | "sealed" };

export const periodKey = ({ year, month }: Period) => `${year}-${String(month).padStart(2, "0")}`;
export const periodStart = (period: Period) => `${periodKey(period)}-01`;
export const periodEnd = (period: Period) =>
  `${periodKey(period)}-${new Date(Date.UTC(period.year, period.month, 0)).getUTCDate()}`;

/** A deadline on a Saturday or Sunday moves to Monday (notes/product-spec.md, the deadline bar). */
export function nextWorkingDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  const shift = { 6: 2, 0: 1 }[date.getUTCDay()] ?? 0;
  date.setUTCDate(date.getUTCDate() + shift);
  return date.toISOString().slice(0, 10);
}

/**
 * The company's first real month, as in firm_workload: the month of its first entry that isn't an opening
 * balance, or the month it was added when that is earlier. create_company opens every month of the year.
 */
export function firstRealMonth(createdAt: string, firstEntry: string | null) {
  const added = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date(createdAt)).slice(0, 7);
  const entry = firstEntry?.slice(0, 7);
  return entry && entry < added ? entry : added;
}

export function vatDeadline(period: Period) {
  const next = period.month === 12 ? { year: period.year + 1, month: 1 } : { year: period.year, month: period.month + 1 };
  return nextWorkingDay(`${periodKey(next)}-20`);
}
