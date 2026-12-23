// The quarter of a small business (#392), form QS or IS: the tax on the income received, as small_tax computes it in the
// database. Pure, so the form can show it while the owner answers. All amounts in integer cents.
import { nextWorkingDay, type Period } from "../periods/calendar";

export const INCOME_SOURCES = ["products", "services", "other", "debts"] as const;
/** Where an income comes from: 7010, 7020, the rest, and debts collected with no invoice behind them. */
export type IncomeSource = (typeof INCOME_SOURCES)[number];
export const ACTIVITIES = ["trade", "services", "rent", "none"] as const;
/** What an income is for ATK: 3%, 9%, the tax on rent (companies only), or not declared here. */
export type Activity = (typeof ACTIVITIES)[number];
export type LegalForm = "company" | "individual";
export type Income = Record<IncomeSource, bigint>;
export type Activities = Partial<Record<IncomeSource, Activity>>;

/** Percents in hundredths: 3 % is 300. `minimumWage` is null when none is known for the quarter. */
export type SmallRates = {
  trade: bigint; services: bigint; rent: bigint; rentDeduction: bigint; minimum: bigint; pensionDivisor: bigint; pensionMinimum: bigint;
  minimumWage: bigint | null;
};

const ZERO = BigInt(0);
const TWO = BigInt(2);
const FULL = BigInt(10000);
const div = (a: bigint, b: bigint) => (a * TWO + b) / (b * TWO); // half up
const max = (a: bigint, b: bigint) => (a > b ? a : b);

export const quarterOf = (month: number) => Math.ceil(month / 3);
export const quarterMonths = (quarter: number) => [quarter * 3 - 2, quarter * 3 - 1, quarter * 3];
const two = (n: number) => String(n).padStart(2, "0");

/** The days of a quarter, and the 15th of the month after it (the next working day on a weekend). */
export function quarterDays({ year, month }: Period) {
  const quarter = quarterOf(month);
  const last = quarter * 3;
  const end = new Date(Date.UTC(year, last, 0)).getUTCDate();
  return {
    quarter, first: `${year}-${two(last - 2)}-01`, last: `${year}-${two(last)}-${two(end)}`,
    dueDate: nextWorkingDay(last === 12 ? `${year + 1}-01-15` : `${year}-${two(last + 1)}-15`),
  };
}

/** The sums of each activity. null: an income has no answer yet. */
export function sumActivities(income: Income, activities: Activities): Record<Activity, bigint> | null {
  const sums = { trade: ZERO, services: ZERO, rent: ZERO, none: ZERO };
  for (const source of INCOME_SOURCES) {
    if (income[source] === ZERO) continue;
    const activity = activities[source];
    if (!activity) return null;
    sums[activity] += income[source];
  }
  // More was given back than sold: nothing to declare on that line.
  return { trade: max(sums.trade, ZERO), services: max(sums.services, ZERO), rent: max(sums.rent, ZERO), none: sums.none };
}

export function smallTax(form: LegalForm, sums: Pick<Record<Activity, bigint>, "trade" | "services" | "rent">, rates: SmallRates) {
  const business = sums.trade + sums.services > ZERO
    ? max(div(sums.trade * rates.trade, FULL) + div(sums.services * rates.services, FULL), rates.minimum) : ZERO;
  const rent = div(sums.rent * (FULL - rates.rentDeduction) * rates.rent, FULL * FULL);
  const pension = form === "individual" && business > ZERO
    ? max(div(business, rates.pensionDivisor), rates.minimumWage === null ? ZERO : div(rates.minimumWage * rates.pensionMinimum, FULL)) : ZERO;
  return { tax: business + rent, pension, total: business + rent + pension };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseQuarterReturn(input: unknown): { companyId: string; year: number; quarter: number; activities: Activities } | null {
  if (typeof input !== "object" || input === null) return null;
  const { companyId, year, quarter, activities } = input as Record<string, unknown>;
  if (typeof companyId !== "string" || !UUID.test(companyId)) return null;
  if (typeof year !== "number" || !Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (typeof quarter !== "number" || ![1, 2, 3, 4].includes(quarter)) return null;
  if (typeof activities !== "object" || activities === null || Array.isArray(activities)) return null;
  const clean: Activities = {};
  for (const [source, activity] of Object.entries(activities)) {
    if (!(INCOME_SOURCES as readonly string[]).includes(source) || !(ACTIVITIES as readonly unknown[]).includes(activity)) return null;
    clean[source as IncomeSource] = activity as Activity;
  }
  return { companyId, year, quarter, activities: clean };
}
