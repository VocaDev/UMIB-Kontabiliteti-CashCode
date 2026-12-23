// The quarter of a small business (#392), with ATK's worked examples of February 2025. supabase/tests/database/
// small_business.test.sql checks small_tax with the same ones.
import { describe, expect, it } from "vitest";
import { parseQuarterReturn, quarterDays, smallTax, sumActivities, type SmallRates } from "./calc";

const c = BigInt;
const rates = (minimumWage: number | null = 35000): SmallRates => ({
  trade: c(300), services: c(900), rent: c(1000), rentDeduction: c(1000), minimum: c(3750), pensionDivisor: c(3), pensionMinimum: c(3000),
  minimumWage: minimumWage === null ? null : c(minimumWage),
});
const sums = (trade: number, services: number, rent = 0) => ({ trade: c(trade), services: c(services), rent: c(rent) });

describe("smallTax", () => {
  it("QS: trade 5 000, services 2 000 and rent 1 000 give 150 + 180 + 90 = 420,00", () => {
    expect(smallTax("company", sums(500000, 200000, 100000), rates())).toEqual({ tax: c(42000), pension: c(0), total: c(42000) });
  });

  it("IS: the three examples, with the pension at a minimum wage of 350", () => {
    expect(smallTax("individual", sums(500000, 200000), rates())).toEqual({ tax: c(33000), pension: c(11000), total: c(44000) });
    expect(smallTax("individual", sums(200000, 80000), rates())).toEqual({ tax: c(13200), pension: c(10500), total: c(23700) });
    expect(smallTax("individual", sums(50000, 20000), rates())).toEqual({ tax: c(3750), pension: c(10500), total: c(14250) });
  });

  it("raises the pension with the minimum wage of 500", () => {
    expect(smallTax("individual", sums(500000, 200000), rates(50000)).pension).toBe(c(15000));
  });

  it("nothing without income, and no minimum on rent alone", () => {
    expect(smallTax("individual", sums(0, 0), rates()).total).toBe(c(0));
    expect(smallTax("company", sums(0, 0, 100000), rates()).tax).toBe(c(9000));
  });

  it("rounds each line half a cent up, as the database does", () => {
    expect(smallTax("company", sums(1000050, 0), rates()).tax).toBe(c(30002)); // 300.015
  });
});

describe("sumActivities", () => {
  const income = { products: c(1000), services: c(200), other: c(0), debts: c(300) };
  it("waits until every income has an answer, and doesn't ask about an empty one", () => {
    expect(sumActivities(income, { products: "trade", services: "services" })).toBeNull();
    expect(sumActivities(income, { products: "trade", services: "services", debts: "trade" })).toEqual({ trade: c(1300), services: c(200), rent: c(0), none: c(0) });
  });
  it("never goes under zero when more was given back than sold", () => {
    expect(sumActivities({ products: c(-500), services: c(0), other: c(0), debts: c(0) }, { products: "trade" })?.trade).toBe(c(0));
  });
});

it("knows the days of a quarter, and moves a deadline from a weekend to Monday", () => {
  expect(quarterDays({ year: 2026, month: 11 })).toEqual({ quarter: 4, first: "2026-10-01", last: "2026-12-31", dueDate: "2027-01-15" });
  expect(quarterDays({ year: 2026, month: 1 })).toEqual({ quarter: 1, first: "2026-01-01", last: "2026-03-31", dueDate: "2026-04-15" });
  expect(quarterDays({ year: 2028, month: 3 }).dueDate).toBe("2028-04-17"); // 15 April 2028 is a Saturday
});

it("reads a return, and refuses anything it doesn't know", () => {
  const good = { companyId: "11111111-1111-4111-8111-111111111111", year: 2026, quarter: 3, activities: { products: "trade" } };
  expect(parseQuarterReturn(good)).toEqual(good);
  expect(parseQuarterReturn({ ...good, activities: {} })).toEqual({ ...good, activities: {} });
  for (const bad of [null, { ...good, quarter: 5 }, { ...good, year: 26 }, { ...good, companyId: "x" }, { ...good, activities: { gifts: "trade" } },
    { ...good, activities: { products: "free" } }, { ...good, activities: [] }]) expect(parseQuarterReturn(bad)).toBeNull();
});
