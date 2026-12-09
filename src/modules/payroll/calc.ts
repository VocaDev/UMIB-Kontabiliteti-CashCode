// The payroll calculation (#215), the same as payroll_amounts in 20261210100000_payroll.sql, so the screen can
// show a person's month while the gross is typed. The database computes again when the month is posted; this
// copy never posts. The rates come from payroll_rates, never from constants here. Exact: integer cents.
import { fromCents, toCents } from "../../lib/money";

/** One row of payroll_rates, as the database sends it (amounts and percents are decimal text). */
export type PayrollRateRow = {
  kind: "wage_tax" | "pension_employee" | "pension_employer" | "minimum_wage";
  valid_from: string;
  valid_to: string | null;
  from_amount: string | null;
  rate: string | null;
  amount: string | null;
};

/** The rates valid on one date. Percents keep their 3 decimals as thousandths (5 % = 5000n). */
export type PayrollRates = {
  employeePension: bigint;
  employerPension: bigint;
  bands: { from: bigint; rate: bigint }[];
  minimumWage: bigint | null;
};

export type PayrollAmounts = { employeePension: string; taxable: string; wageTax: string; net: string; employerPension: string };

const PERCENT = /^(\d{1,3})(?:\.(\d{1,3}))?$/;
const milli = (percent: string) => {
  const m = PERCENT.exec(percent);
  if (!m) throw new RangeError(`Invalid rate: "${percent}"`);
  return BigInt(m[1]) * BigInt(1000) + BigInt((m[2] ?? "").padEnd(3, "0"));
};
// cents × thousandths of a percent → cents, half up (all amounts here are positive).
const SCALE = BigInt(100_000);
const toWholeCents = (value: bigint) => (value + SCALE / BigInt(2)) / SCALE;

/** The rates in force on a date (YYYY-MM-DD), like the database: for each kind the latest valid_from. Null if any is missing. */
export function ratesOn(rows: PayrollRateRow[], date: string): PayrollRates | null {
  const valid = rows.filter((r) => r.valid_from <= date && (r.valid_to === null || r.valid_to >= date));
  const latest = (kind: PayrollRateRow["kind"]) =>
    valid.filter((r) => r.kind === kind).sort((a, b) => b.valid_from.localeCompare(a.valid_from))[0];
  const ee = latest("pension_employee");
  const er = latest("pension_employer");
  const bandsFrom = latest("wage_tax")?.valid_from;
  if (!ee?.rate || !er?.rate || !bandsFrom) return null;
  const bands = valid
    .filter((r) => r.kind === "wage_tax" && r.valid_from === bandsFrom)
    .map((r) => ({ from: toCents(r.from_amount ?? "0"), rate: milli(r.rate ?? "0") }))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const min = latest("minimum_wage")?.amount;
  return { employeePension: milli(ee.rate), employerPension: milli(er.rate), bands, minimumWage: min ? toCents(min) : null };
}

/** One person's month: pension = gross × rate; taxable = gross − pension; tax = the sum over the bands; net = the rest. */
export function payrollAmounts(gross: string | bigint, rates: PayrollRates): PayrollAmounts {
  const g = toCents(gross);
  if (g <= BigInt(0)) throw new RangeError("The gross must be above zero");
  const ee = toWholeCents(g * rates.employeePension);
  const er = toWholeCents(g * rates.employerPension);
  const taxable = g - ee;
  let tax = BigInt(0);
  rates.bands.forEach((band, i) => {
    if (taxable <= band.from) return;
    const next = rates.bands[i + 1]?.from;
    const top = next !== undefined && next < taxable ? next : taxable;
    tax += (top - band.from) * band.rate;
  });
  const wageTax = toWholeCents(tax);
  return {
    employeePension: fromCents(ee), taxable: fromCents(taxable), wageTax: fromCents(wageTax),
    net: fromCents(g - ee - wageTax), employerPension: fromCents(er),
  };
}

/** True when a full-time gross is below the minimum wage in force. */
export const belowMinimum = (gross: string | bigint, rates: PayrollRates) =>
  rates.minimumWage !== null && toCents(gross) < rates.minimumWage;
