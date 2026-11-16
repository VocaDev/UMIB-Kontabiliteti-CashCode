import { describe, expect, it } from "vitest";
import { checkPostingDate, formatDate, isPostingAllowed, parseDateInput, type PostingDateContext } from "./postingDate";

// Today is 15 November 2026. October is still open, September is sealed.
const ctx: PostingDateContext = {
  today: "2026-11-15",
  openMonths: ["2026-10", "2026-11"],
  sealedMonths: [{ month: "2026-09", sealedBy: "Genti Voca" }],
};

describe("checkPostingDate: the six cases of the spec", () => {
  it("1. current open month: allowed, nothing special", () => {
    const r = checkPostingDate("12.11.2026", ctx);
    expect(r).toEqual({ kind: "ok", date: "2026-11-12" });
    expect(isPostingAllowed(r)).toBe(true);
  });

  it("2. previous month, still open: allowed, with a warning", () => {
    const r = checkPostingDate("20.10.2026", ctx);
    expect(r).toEqual({ kind: "previous", date: "2026-10-20", month: "2026-10" });
    expect(isPostingAllowed(r)).toBe(true);
  });

  it("3. sealed month: blocked, names who sealed it and offers the first open day", () => {
    const r = checkPostingDate("30.09.2026", ctx);
    expect(r).toEqual({
      kind: "sealed",
      date: "2026-09-30",
      month: "2026-09",
      sealedBy: "Genti Voca",
      firstOpenDay: "2026-10-01",
    });
    expect(isPostingAllowed(r)).toBe(false);
  });

  it("4. wrong year: blocked, with \"Did you mean 20.10.2026?\"", () => {
    const r = checkPostingDate("20.10.2025", ctx);
    expect(r).toEqual({ kind: "wrongYear", date: "2025-10-20", suggestion: "2026-10-20" });
    expect(isPostingAllowed(r)).toBe(false);
    // A year typed too far ahead, for this month.
    expect(checkPostingDate("12.11.2027", ctx)).toMatchObject({ kind: "wrongYear", suggestion: "2026-11-12" });
  });

  it("5. next month: allowed, with a warning", () => {
    const r = checkPostingDate("01.12.2026", ctx);
    expect(r).toEqual({ kind: "future", date: "2026-12-01", month: "2026-12" });
    expect(isPostingAllowed(r)).toBe(true);
  });

  it("6. further ahead, or not a real date: blocked", () => {
    // Two months ahead. 05.01.2026 isn't open either, so no "Did you mean" here.
    expect(checkPostingDate("05.01.2027", ctx)).toEqual({ kind: "outOfRange", date: "2027-01-05" });
    const far = checkPostingDate("10.02.2026", ctx);
    expect(far).toEqual({ kind: "outOfRange", date: "2026-02-10" });
    expect(isPostingAllowed(far)).toBe(false);
    expect(checkPostingDate("15.03.2027", { ...ctx, today: "2026-12-10" })).toEqual({
      kind: "outOfRange",
      date: "2027-03-15",
    });
    for (const bad of ["31.11.2026", "29.02.2026", "abc", "", "1.13.2026"]) {
      const r = checkPostingDate(bad, ctx);
      expect(r).toEqual({ kind: "invalid" });
      expect(isPostingAllowed(r)).toBe(false);
    }
  });
});

describe("checkPostingDate across the new year", () => {
  const jan: PostingDateContext = {
    today: "2027-01-10",
    openMonths: ["2026-12", "2027-01"],
    sealedMonths: [],
  };

  it("treats December as the previous open month, not a wrong year", () => {
    expect(checkPostingDate("28.12.2026", jan).kind).toBe("previous");
  });

  it("treats a December date as next month when today is in December", () => {
    expect(checkPostingDate("03.01.2027", { ...jan, today: "2026-12-20", openMonths: ["2026-12"] }).kind).toBe("future");
  });

  it("has no first open day when no later month is open", () => {
    const r = checkPostingDate("05.12.2026", { ...jan, openMonths: [], sealedMonths: [{ month: "2026-12", sealedBy: "A" }] });
    expect(r).toMatchObject({ kind: "sealed", firstOpenDay: null });
  });
});

describe("parseDateInput and formatDate", () => {
  it("reads the usual ways people type a date", () => {
    expect(parseDateInput("5.1.2026")).toBe("2026-01-05");
    expect(parseDateInput("05/01/2026")).toBe("2026-01-05");
    expect(parseDateInput("2026-01-05")).toBe("2026-01-05");
    expect(parseDateInput("29.02.2028")).toBe("2028-02-29");
  });

  it("formats an ISO date for people", () => {
    expect(formatDate("2026-10-20")).toBe("20.10.2026");
  });
});
