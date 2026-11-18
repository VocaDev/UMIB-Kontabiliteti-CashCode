import { describe, expect, it } from "vitest";
import { parseEntryForm } from "./schema";

const COMPANY = "11111111-1111-4111-8111-111111111111";
const REQUEST = "22222222-2222-4222-8222-222222222222";
const BANK = "33333333-3333-4333-8333-333333333333";
const SALES = "44444444-4444-4444-8444-444444444444";

function form(fields: Record<string, string | string[]>) {
  const base: Record<string, string | string[]> = {
    companyId: COMPANY,
    sourceId: REQUEST,
    entryDate: "18.11.2026",
    description: "Sale for cash",
    account: [BANK, SALES],
    debit: ["1 234,50", ""],
    credit: ["", "1234.50"],
    ...fields,
  };
  const list = (name: string) => [base[name]].flat();
  return { get: (name: string) => list(name)[0], getAll: (name: string) => list(name) };
}

describe("parseEntryForm", () => {
  it("turns what was typed into the strings post_entry takes", () => {
    expect(parseEntryForm(form({}))).toEqual({
      ok: true,
      data: {
        companyId: COMPANY,
        sourceId: REQUEST,
        entryDate: "2026-11-18",
        description: "Sale for cash",
        lines: [
          { accountId: BANK, debit: "1234.50", credit: "0.00" },
          { accountId: SALES, debit: "0.00", credit: "1234.50" },
        ],
      },
    });
  });

  it("never rounds through a float: 0,10 + 0,20 stays exact", () => {
    const parsed = parseEntryForm(form({ account: [BANK, SALES], debit: ["0,10", "0,20"], credit: ["", ""] }));
    expect(parsed.ok && parsed.data.lines.map((l) => l.debit)).toEqual(["0.10", "0.20"]);
  });

  it("skips rows left empty", () => {
    const parsed = parseEntryForm(form({ account: [BANK, SALES, "", ""], debit: ["5", "", "", ""], credit: ["", "5", "", ""] }));
    expect(parsed.ok && parsed.data.lines).toHaveLength(2);
  });

  it("leaves the balance to the database, so an unbalanced entry reaches KX001", () => {
    const parsed = parseEntryForm(form({ debit: ["100", ""], credit: ["", "90"] }));
    expect(parsed.ok).toBe(true);
  });

  it("leaves the number of lines and both-sides to the database too (KX002, KX007)", () => {
    expect(parseEntryForm(form({ account: [BANK], debit: ["5"], credit: [""] })).ok).toBe(true);
    expect(parseEntryForm(form({ debit: ["5", ""], credit: ["5", "5"] })).ok).toBe(true);
  });

  it("rejects an amount that is not clearly an amount: KX007", () => {
    for (const bad of ["abc", "1.234", "-5", "1,234,5", "1e3"]) {
      expect(parseEntryForm(form({ debit: [bad, ""] }))).toEqual({ ok: false, code: "KX007" });
    }
  });

  it("rejects an amount on a line without an account: KX003", () => {
    expect(parseEntryForm(form({ account: ["", SALES], debit: ["5", ""] }))).toEqual({ ok: false, code: "KX003" });
    expect(parseEntryForm(form({ account: ["not-an-id", SALES] }))).toEqual({ ok: false, code: "KX003" });
  });

  it("rejects a bad company, request id, date and description", () => {
    expect(parseEntryForm(form({ companyId: "x" }))).toEqual({ ok: false, code: "form.company" });
    expect(parseEntryForm(form({ sourceId: "" }))).toEqual({ ok: false, code: "form.request" });
    expect(parseEntryForm(form({ entryDate: "31.02.2026" }))).toEqual({ ok: false, code: "form.date" });
    expect(parseEntryForm(form({ description: "   " }))).toEqual({ ok: false, code: "form.description" });
    expect(parseEntryForm(form({ description: "x".repeat(501) }))).toEqual({ ok: false, code: "form.description" });
  });

  it("accepts an ISO date too", () => {
    const parsed = parseEntryForm(form({ entryDate: "2026-10-31" }));
    expect(parsed.ok && parsed.data.entryDate).toBe("2026-10-31");
  });
});
