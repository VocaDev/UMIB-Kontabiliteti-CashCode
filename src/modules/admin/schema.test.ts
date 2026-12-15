import { describe, expect, it } from "vitest";
import { aiDailyLimit, fromRetryError, kosovoToday, monthRange, parseJobId, parseMonth, parsePage, parseSearch, parseStatus, parseType, shiftMonth } from "./schema";

describe("what the admin pages take from the URL", () => {
  it("keeps only a known status and job type", () => {
    expect([parseStatus("failed"), parseStatus("deleted"), parseStatus(["failed"]), parseStatus(undefined)]).toEqual(["failed", null, null, null]);
    expect([parseType("import_bank"), parseType("' or 1=1"), parseType("")]).toEqual(["import_bank", null, null]);
  });

  it("reads a page number from 1 to 10 000", () => {
    expect(["3", "0", "-2", "1.5", "x", "99999", "1e9", undefined, ["2"]].map(parsePage)).toEqual([3, 1, 1, 1, 1, 10_000, 1, 1, 1]);
  });

  it("trims the search and cuts it at 100 characters", () => {
    expect(parseSearch("  Furra ")).toBe("Furra");
    expect(parseSearch("a".repeat(300))).toHaveLength(100);
    expect(parseSearch(["a", "b"])).toBe("");
  });

  it("opens a real month up to the current one, else the current one", () => {
    const today = "2026-12-15";
    expect(parseMonth("2026-02", today)).toBe("2026-02");
    for (const bad of ["2027-01", "2026-13", "2019-12", "december", undefined]) expect(parseMonth(bad, today)).toBe("2026-12");
  });

  it("moves between months and knows their last day", () => {
    expect([shiftMonth("2026-12", 1), shiftMonth("2026-01", -1)]).toEqual(["2027-01", "2025-12"]);
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("takes today from Kosovo's clock", () => {
    expect(kosovoToday(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });

  it("reads the AI limit like the worker: 50 unless a whole number above zero is set", () => {
    expect(["", "20", " 7 ", "0", "-1", "ten"].map((raw) => aiDailyLimit(raw))).toEqual([50, 20, 7, 50, 50, 50]);
  });
});

describe("the retry", () => {
  it("accepts only a UUID as a job id", () => {
    const id = "7b0000a0-0000-0000-0000-000000000001";
    expect([parseJobId(id), parseJobId("1"), parseJobId({ id }), parseJobId(null)]).toEqual([id, null, null, null]);
  });

  it("maps the database's codes", () => {
    expect(["KX006", "KX010", "KX999", "connection reset"].map((message) => fromRetryError({ message }))).toEqual(["notAllowed", "notFailed", "failed", "failed"]);
  });
});
