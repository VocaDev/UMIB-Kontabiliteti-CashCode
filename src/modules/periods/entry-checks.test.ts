import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { checkEntries, getEntryWarnings, isRoundAmount, outsideWorkingHours, type CheckedEntry } from "./entry-checks";

const entry = (over: Partial<CheckedEntry> = {}): CheckedEntry => ({ id: "e1", entry_no: "RK-2026-0001", source: "manual",
  posted_at: "2026-11-16T10:00:00+00:00", lines: [{ debit: "118.00" }, { debit: "0.00" }], ...over });

describe("entries posted outside working hours", () => {
  it.each([
    ["2026-11-16T06:00:00+00:00", false, "Monday 07:00 in winter"],
    ["2026-11-16T05:59:00+00:00", true, "Monday 06:59"],
    ["2026-11-16T18:59:00+00:00", false, "Monday 19:59"],
    ["2026-11-16T19:00:00+00:00", true, "Monday 20:00"],
    ["2026-07-13T05:00:00+00:00", false, "Monday 07:00 in summer time"],
    ["2026-07-13T18:00:00+00:00", true, "Monday 20:00 in summer time"],
    ["2026-11-15T23:30:00+00:00", true, "Monday 00:30, still Sunday in UTC"],
    ["2026-11-14T11:00:00+00:00", false, "Saturday noon"],
    ["2026-11-15T11:00:00+00:00", true, "Sunday noon"],
  ])("%s is outside: %s (%s)", (postedAt, outside) => expect(outsideWorkingHours(postedAt)).toBe(outside));
});

describe("round amounts", () => {
  it.each([["1000.00", true], ["1500.00", true], ["25000.00", true], ["500.00", false], ["999.99", false], ["1000.01", false],
    ["1180.00", false], ["1250.00", false]])("%s is round: %s", (amount, round) =>
    expect(isRoundAmount(BigInt(amount.replace(".", "")))).toBe(round));

  it("takes the entry's total, not one line, and skips entries that are round by nature", () => {
    expect(checkEntries([entry({ lines: [{ debit: "600.00" }, { debit: "400.00" }, { debit: "0.00" }] })]).round)
      .toEqual([{ id: "e1", entryNo: "RK-2026-0001", amount: "1000.00" }]);
    expect(checkEntries([entry({ lines: [{ debit: "1000.00" }, { debit: "180.00" }] })]).round).toEqual([]);
    for (const source of ["opening", "closing", "depreciation", "payroll", "stock", "tax", "reversal"]) {
      expect(checkEntries([entry({ source, lines: [{ debit: "5000.00" }] })]).round).toEqual([]);
    }
  });
});

it("reads the month's entries of the open company only, with the debits as text", async () => {
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (url) => {
    const { pathname, searchParams } = new URL(String(url));
    expect(pathname).toBe("/rest/v1/journal_entries");
    expect(searchParams.get("company_id")).toBe("eq.company-a");
    expect(searchParams.get("period_id")).toBe("eq.october");
    expect(searchParams.get("select")).toContain("lines:journal_lines(debit::text)");
    return Response.json([entry({ posted_at: "2026-11-15T11:00:00+00:00" }), entry({ id: "e2", entry_no: "RK-2026-0002", lines: [{ debit: "2000.00" }] })]);
  } } });
  const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };
  expect(await getEntryWarnings({ db, company, period: { id: "october", year: 2026, month: 10, status: "open" } })).toEqual({
    afterHours: [{ id: "e1", entryNo: "RK-2026-0001" }], round: [{ id: "e2", entryNo: "RK-2026-0002", amount: "2000.00" }] });
});
