import { describe, expect, it } from "vitest";
import { firstRealMonth, nextWorkingDay, periodEnd, periodKey, periodStart, vatDeadline } from "./calendar";

// Helper period objects
const p2026m3 = { year: 2026, month: 3 };
const p2026m10 = { year: 2026, month: 10 };
const p2026m12 = { year: 2026, month: 12 };
const p2026m1 = { year: 2026, month: 1 };
const p2026m11 = { year: 2026, month: 11 };
const p2026m4 = { year: 2026, month: 4 };
const p2026m2 = { year: 2026, month: 2 };
const p2028m2 = { year: 2028, month: 2 };
const p2000m2 = { year: 2000, month: 2 };
const p2100m2 = { year: 2100, month: 2 };
const p2026m9 = { year: 2026, month: 9 };
const p2026m10b = { year: 2026, month: 10 };

// periodKey tests
describe("periodKey", () => {
  it("pads month to two digits", () => {
    expect(periodKey(p2026m3)).toBe("2026-03");
    expect(periodKey(p2026m10)).toBe("2026-10");
    expect(periodKey(p2026m12)).toBe("2026-12");
  });
});

// periodStart tests
describe("periodStart", () => {
  it("returns first day of the month", () => {
    expect(periodStart(p2026m3)).toBe("2026-03-01");
    expect(periodStart(p2026m11)).toBe("2026-11-01");
  });
});

// periodEnd tests
describe("periodEnd", () => {
  it("returns last day of month for regular months", () => {
    expect(periodEnd(p2026m1)).toBe("2026-01-31");
    expect(periodEnd(p2026m4)).toBe("2026-04-30");
    expect(periodEnd(p2026m12)).toBe("2026-12-31");
  });
  it("handles leap years correctly", () => {
    expect(periodEnd(p2026m2)).toBe("2026-02-28");
    expect(periodEnd(p2028m2)).toBe("2028-02-29");
    expect(periodEnd(p2000m2)).toBe("2000-02-29");
    expect(periodEnd(p2100m2)).toBe("2100-02-28");
  });
});

// vatDeadline tests
describe("vatDeadline", () => {
  it("returns 20th of next month", () => {
    expect(vatDeadline(p2026m1)).toBe("2026-02-20");
    expect(vatDeadline(p2026m9)).toBe("2026-10-20");
    expect(vatDeadline(p2026m10b)).toBe("2026-11-20");
  });
  it("rolls over to next year on December", () => {
    expect(vatDeadline(p2026m12)).toBe("2027-01-20");
  });
});

describe("deadlines on a weekend", () => {
  it("move to Monday, and only then", () => {
    expect(vatDeadline({ year: 2026, month: 11 })).toBe("2026-12-21");
    expect(["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map(nextWorkingDay))
      .toEqual(["2026-12-18", "2026-12-21", "2026-12-21", "2026-12-21"]);
    expect(nextWorkingDay("2027-01-31")).toBe("2027-02-01");
  });
});

describe("firstRealMonth", () => {
  it("is the month the company was added, or of its first entry when that is earlier", () => {
    expect(firstRealMonth("2026-12-21T10:00:00Z", null)).toBe("2026-12");
    expect(firstRealMonth("2026-12-21T10:00:00Z", "2026-09-03")).toBe("2026-09");
    expect(firstRealMonth("2026-12-21T10:00:00Z", "2027-01-05")).toBe("2026-12");
    // 23:30 UTC on 30 November is already December in Kosovo.
    expect(firstRealMonth("2026-11-30T23:30:00Z", null)).toBe("2026-12");
  });
});
