import { describe, expect, it } from "vitest";
import { depreciationPlan } from "./calc";

describe("depreciationPlan: the same schedule as fixed_assets.test.sql", () => {
  it("1 200.00 over 5 years: 20.00 a month, November 2026 to October 2031", () => {
    expect(depreciationPlan("1200.00", 5, "2026-10-19")).toEqual({
      months: 60, monthly: "20.00", last: "20.00", firstMonth: "2026-11", lastMonth: "2031-10",
    });
  });

  it("1 000.00 over 3 years: 27.77 rounded down, and the last month takes the rest", () => {
    const plan = depreciationPlan("1000.00", 3, "2024-01-10");
    expect(plan).toEqual({ months: 36, monthly: "27.77", last: "28.05", firstMonth: "2024-02", lastMonth: "2027-01" });
    expect(Math.round((Number(plan.monthly) * 35 + Number(plan.last)) * 100)).toBe(100000);
  });

  it("never gives a negative month, even for a tiny cost", () => {
    expect(depreciationPlan("0.50", 5, "2026-01-15")).toMatchObject({ monthly: "0.00", last: "0.50" });
  });

  it("crosses the year: bought in December, it starts in January", () => {
    expect(depreciationPlan(BigInt(60000), 1, "2026-12-05")).toMatchObject({ firstMonth: "2027-01", lastMonth: "2027-12", monthly: "50.00" });
  });

  it.each([
    ["a cost of zero", "0", 5, "2026-01-01"],
    ["no years", "100", 0, "2026-01-01"],
    ["more than 50 years", "100", 51, "2026-01-01"],
    ["half a year", "100", 1.5, "2026-01-01"],
    ["a date that isn't one", "100", 5, "12.10.2026"],
  ])("refuses %s", (_name, cost, years, date) => {
    expect(() => depreciationPlan(cost, years, date)).toThrow(RangeError);
  });
});
