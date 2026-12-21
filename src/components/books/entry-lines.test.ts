import { describe, expect, it, vi } from "vitest";
import { entryTotals, recordEntry, toDraft, type EntryActions, type EntryLine } from "./entry-lines";

const COMPANY = "11111111-1111-4111-8111-111111111111";
const line = (key: number, account: string, debit: string | null, credit: string | null): EntryLine => ({ key, account, debit, credit });
const lines = [line(0, "acc-bank", "1234.56", null), line(1, "acc-sales", null, "1234.56")];
const DRAFT = "33333333-3333-4333-8333-333333333333";
const draft = (draftId: string | null = DRAFT, rows = lines) =>
  toDraft({ draftId, companyId: COMPANY, entryDate: "2026-12-07", description: "Arka në bankë", lines: rows });

describe("entryTotals", () => {
  it("adds the debits and the credits in cents, never as floats", () => {
    const rows = [line(0, "a", "0.10", null), line(1, "b", "0.20", null), line(2, "c", null, "0.30")];
    expect(entryTotals(rows)).toEqual({ debit: BigInt(30), credit: BigInt(30), difference: BigInt(0) });
  });

  it("shows the difference of an unbalanced entry, and empty lines count as zero", () => {
    expect(entryTotals([line(0, "a", "100", null), line(1, "b", null, "99.99"), line(2, "", null, null)]))
      .toEqual({ debit: BigInt(10000), credit: BigInt(9999), difference: BigInt(1) });
  });
});

describe("toDraft", () => {
  it("is a manual draft of the company, with each line's money as decimal text and the empty side as 0", () => {
    expect(draft()).toEqual({
      id: DRAFT, companyId: COMPANY, entryDate: "2026-12-07", description: "Arka në bankë", source: "manual",
      partnerId: null, categoryId: null, documentId: null,
      lines: [
        { accountId: "acc-bank", debit: "1234.56", credit: "0", partnerId: null, description: null, vatCodeId: null, vatRole: null },
        { accountId: "acc-sales", debit: "0", credit: "1234.56", partnerId: null, description: null, vatCodeId: null, vatRole: null },
      ],
    });
  });

  it("leaves out an empty row but keeps a row with only an account or only an amount, for the server to refuse", () => {
    const rows = [...lines, line(2, "", null, null), line(3, "acc-x", null, null), line(4, "", "5", null)];
    expect(draft(DRAFT, rows).lines.map((l) => l.accountId)).toEqual(["acc-bank", "acc-sales", "acc-x", ""]);
  });
});

describe("recordEntry (#388)", () => {
  const record = (answer: Awaited<ReturnType<EntryActions["recordDraft"]>>) => vi.fn(async () => answer);

  it("saves and posts in one call, with the form's own id", async () => {
    const recordDraft = record({ ok: true, data: { entryId: "entry-1" } });
    expect(await recordEntry(draft(), { recordDraft })).toEqual({ ok: true, data: { entryId: "entry-1" } });
    expect(recordDraft).toHaveBeenCalledExactlyOnceWith(draft());
  });

  it("gives back the refusal of a sealed or a declared month, and an unbalanced entry", async () => {
    for (const code of ["KX004", "KX013", "KX001"] as const) {
      expect(await recordEntry(draft(), { recordDraft: record({ ok: false, code }) })).toEqual({ ok: false, code });
    }
  });

  it("turns a thrown error (a lost connection) into 'failed'", async () => {
    expect(await recordEntry(draft(), { recordDraft: vi.fn(async () => { throw new Error("network"); }) })).toEqual({ ok: false, code: "failed" });
  });
});
