export type Period = { year: number; month: number };
export type AccountingPeriod = Period & { id: string; status: "open" | "sealed" };

export const periodKey = ({ year, month }: Period) => `${year}-${String(month).padStart(2, "0")}`;
export const periodStart = (period: Period) => `${periodKey(period)}-01`;
export const periodEnd = (period: Period) =>
  `${periodKey(period)}-${new Date(Date.UTC(period.year, period.month, 0)).getUTCDate()}`;

export function vatDeadline(period: Period) {
  const next = period.month === 12 ? { year: period.year + 1, month: 1 } : { year: period.year, month: period.month + 1 };
  return `${periodKey(next)}-20`;
}
