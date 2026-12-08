import { beforeEach, describe, expect, it } from "vitest";
import { getCaseAccounts, listVatCases } from "./queries";

// A fake database: each table answers with its own rows, and the filters are recorded.
type Reply = { data: unknown; error: { code?: string } | null };
let replies: Record<string, Reply> = {};
const calls: unknown[][] = [];
function table(name: string) {
  const chain = {
    select: (columns: string) => (calls.push([name, "select", columns]), chain),
    eq: (column: string, value: unknown) => (calls.push([name, "eq", column, value]), chain),
    in: (column: string, values: unknown) => (calls.push([name, "in", column, values]), chain),
    order: (column: string) => (calls.push([name, "order", column]), chain),
    then: (resolve: (value: Reply) => unknown) => resolve(replies[name] ?? { data: [], error: null }),
  };
  return chain;
}
const db = { from: table } as unknown as Parameters<typeof getCaseAccounts>[0];

beforeEach(() => {
  replies = {};
  calls.length = 0;
});

describe("getCaseAccounts", () => {
  it("lists the company's postable accounts, without the VAT accounts", async () => {
    replies = {
      accounts: { data: [
        { id: "a2610", code: "2610", name_sq: "Banka", name_en: "Bank", type: "asset" },
        { id: "a4020", code: "4020", name_sq: "Furnitorët e huaj", name_en: null, type: "liability" },
        { id: "a4710", code: "4710", name_sq: "TVSH e zbritshme", name_en: "Input VAT", type: "asset" },
        { id: "a4720", code: "4720", name_sq: "TVSH e pagueshme", name_en: "VAT payable", type: "liability" },
      ], error: null },
      posting_accounts: { data: [{ account_id: "a4710" }, { account_id: "a4720" }], error: null },
    };
    expect(await getCaseAccounts(db, "c1")).toEqual([
      { id: "a2610", code: "2610", nameSq: "Banka", nameEn: "Bank", type: "asset" },
      { id: "a4020", code: "4020", nameSq: "Furnitorët e huaj", nameEn: "Furnitorët e huaj", type: "liability" },
    ]);
    expect(calls).toEqual(expect.arrayContaining([
      ["accounts", "eq", "company_id", "c1"], ["accounts", "eq", "is_postable", true], ["accounts", "eq", "is_active", true],
      ["accounts", "in", "type", ["asset", "liability", "expense", "revenue"]],
      ["posting_accounts", "eq", "company_id", "c1"], ["posting_accounts", "in", "purpose", ["vat_input", "vat_output"]],
    ]));
  });

  it("throws when a read fails", async () => {
    replies = { posting_accounts: { data: null, error: { code: "42501" } } };
    await expect(getCaseAccounts(db, "c1")).rejects.toThrow("posting_accounts failed (42501)");
  });
});

describe("listVatCases", () => {
  it("reads the month's case entries, then their cases, in the entries' order", async () => {
    replies = {
      journal_entries: { data: [
        { id: "e1", entry_no: "RK-2026-0001", entry_date: "2026-10-15" },
        { id: "e2", entry_no: "RK-2026-0002", entry_date: "2026-10-20" },
      ], error: null },
      vat_cases: { data: [
        { entry_id: "e2", kind: "import", document_no: "2026/MIT/04417", partner_name: "Hefe GmbH", base: "1850.00", vat: "333.00" },
        { entry_id: "e1", kind: "reverse_charge", document_no: "FB-2026-10", partner_name: "Meta", base: "1000.00", vat: "180.00" },
      ], error: null },
    };
    expect(await listVatCases(db, "c1", "p10")).toEqual([
      { entryId: "e1", entryNo: "RK-2026-0001", entryDate: "2026-10-15", kind: "reverse_charge", documentNo: "FB-2026-10",
        partnerName: "Meta", base: "1000.00", vat: "180.00" },
      { entryId: "e2", entryNo: "RK-2026-0002", entryDate: "2026-10-20", kind: "import", documentNo: "2026/MIT/04417",
        partnerName: "Hefe GmbH", base: "1850.00", vat: "333.00" },
    ]);
    expect(calls).toEqual(expect.arrayContaining([
      ["journal_entries", "eq", "company_id", "c1"], ["journal_entries", "eq", "period_id", "p10"],
      ["journal_entries", "eq", "source", "vat_case"],
      ["vat_cases", "eq", "company_id", "c1"], ["vat_cases", "in", "entry_id", ["e1", "e2"]],
      ["vat_cases", "select", "entry_id, kind, document_no, partner_name, base::text, vat::text"],
    ]));
  });

  it("asks nothing more in a month with no case", async () => {
    expect(await listVatCases(db, "c1", "p10")).toEqual([]);
    expect(calls.some(([name]) => name === "vat_cases")).toBe(false);
  });

  it("throws when a read fails", async () => {
    replies = { journal_entries: { data: null, error: { code: "57014" } } };
    await expect(listVatCases(db, "c1", "p10")).rejects.toThrow("journal_entries failed (57014)");
  });
});
