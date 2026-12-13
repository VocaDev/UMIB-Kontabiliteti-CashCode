import { describe, expect, it } from "vitest";
import { sumCents, toCents } from "../../lib/money";
import { belowMinimum, payrollAmounts, ratesOn, type PayrollRateRow } from "./calc";

// The rows of 20261210100000_payroll.sql, as the database sends them.
const row = (kind: PayrollRateRow["kind"], valid_from: string, from_amount: string | null, rate: string | null, amount: string | null = null): PayrollRateRow =>
  ({ kind, valid_from, valid_to: null, from_amount, rate, amount });
const ROWS: PayrollRateRow[] = [
  row("wage_tax", "2026-01-01", "0.00", "0.000"),
  row("wage_tax", "2026-01-01", "250.00", "8.000"),
  row("wage_tax", "2026-01-01", "450.00", "10.000"),
  row("pension_employee", "2026-01-01", null, "5.000"),
  row("pension_employer", "2026-01-01", null, "5.000"),
  row("minimum_wage", "2026-07-01", null, null, "500.00"),
];
const DEC = ratesOn(ROWS, "2026-12-31")!;
const parts = (gross: string) => Object.values(payrollAmounts(gross, DEC)).join("/");

describe("payrollAmounts: the same results as payroll.test.sql", () => {
  it.each([
    ["800.00", "40.00/760.00/47.00/713.00/40.00"],
    ["250.00", "12.50/237.50/0.00/237.50/12.50"],
    ["500.00", "25.00/475.00/18.50/456.50/25.00"],
    ["333.33", "16.67/316.66/5.33/311.33/16.67"],
    ["450.00", "22.50/427.50/14.20/413.30/22.50"],
    ["1000.00", "50.00/950.00/66.00/884.00/50.00"],
  ])("%s gives pension/taxable/tax/net/employer %s", (gross, expected) => {
    expect(parts(gross)).toBe(expected);
  });

  it("adds up: gross = pension + tax + net, to the cent", () => {
    for (const gross of ["263.17", "451.01", "999.99", "12345.67"]) {
      const a = payrollAmounts(gross, DEC);
      expect(sumCents([a.employeePension, a.wageTax, a.net])).toBe(toCents(gross));
    }
  });

  it("refuses a gross of zero or below", () => {
    expect(() => payrollAmounts("0.00", DEC)).toThrow(RangeError);
    expect(() => payrollAmounts("-5.00", DEC)).toThrow(RangeError);
  });
});

describe("ratesOn", () => {
  it("has no rates before 2026, like the database (KX007)", () => {
    expect(ratesOn(ROWS, "2025-12-31")).toBeNull();
  });

  it("takes the latest set of bands, so a new law changes only its own months", () => {
    const rows = [...ROWS, row("wage_tax", "2027-01-01", "0.00", "0.000"), row("wage_tax", "2027-01-01", "300.00", "8.000"),
      row("wage_tax", "2027-01-01", "500.00", "10.000")];
    expect(payrollAmounts("800.00", ratesOn(rows, "2027-01-31")!).wageTax).toBe("42.00");
    expect(payrollAmounts("800.00", ratesOn(rows, "2026-12-31")!).wageTax).toBe("47.00");
  });

  it("knows the minimum wage only from 1 July 2026", () => {
    expect(belowMinimum("450.00", DEC)).toBe(true);
    expect(belowMinimum("500.00", DEC)).toBe(false);
    expect(belowMinimum("450.00", ratesOn(ROWS, "2026-06-30")!)).toBe(false);
  });

  it("keeps the employer's rate apart from the employee's", () => {
    const rows = ROWS.map((r) => (r.kind === "pension_employer" ? { ...r, rate: "6.500" } : r));
    expect(payrollAmounts("800.00", ratesOn(rows, "2026-12-31")!)).toMatchObject({ employeePension: "40.00", employerPension: "52.00", net: "713.00" });
  });

  it("reads a rate with decimals exactly", () => {
    const rows = ROWS.map((r) => (r.kind === "pension_employee" ? { ...r, rate: "5.125" } : r));
    expect(payrollAmounts("800.00", ratesOn(rows, "2026-12-31")!).employeePension).toBe("41.00");
    expect(payrollAmounts("333.33", ratesOn(rows, "2026-12-31")!).employeePension).toBe("17.08");
  });
});
