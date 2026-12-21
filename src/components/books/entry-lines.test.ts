import { describe, expect, it, vi } from "vitest";
import { NO_VAT, PAYMENT, entryTotals, lineVats, partnerSide, saveAndPostEntry, toDraft, vatNeed, type EntryActions, type EntryLine, type EntryVat } from "./entry-lines";

const COMPANY = "11111111-1111-4111-8111-111111111111";
const line = (key: number, account: string, debit: string | null, credit: string | null): EntryLine => ({ key, account, debit, credit });
const lines = [line(0, "acc-bank", "1234.56", null), line(1, "acc-sales", null, "1234.56")];
const draft = (draftId: string | null = null, rows = lines) =>
  toDraft({ draftId, companyId: COMPANY, entryDate: "2026-12-07", description: "Arka në bankë", lines: rows });

function actions(over: Partial<EntryActions> = {}): EntryActions {
  return {
    saveDraft: vi.fn(async () => ({ ok: true, data: { draftId: "draft-1" } }) as const),
    postDraft: vi.fn(async () => ({ ok: true, data: { entryId: "entry-1" } }) as const),
    rejectDraft: vi.fn(async () => ({ ok: true, data: null }) as const),
    ...over,
  };
}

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
      id: null, companyId: COMPANY, entryDate: "2026-12-07", description: "Arka në bankë", source: "manual",
      partnerId: null, categoryId: null, documentId: null,
      lines: [
        { accountId: "acc-bank", debit: "1234.56", credit: "0", partnerId: null, description: null, vatCodeId: null, vatRole: null },
        { accountId: "acc-sales", debit: "0", credit: "1234.56", partnerId: null, description: null, vatCodeId: null, vatRole: null },
      ],
    });
  });

  it("leaves out an empty row but keeps a row with only an account or only an amount, for the server to refuse", () => {
    const rows = [...lines, line(2, "", null, null), line(3, "acc-x", null, null), line(4, "", "5", null)];
    expect(draft(null, rows).lines.map((l) => l.accountId)).toEqual(["acc-bank", "acc-sales", "acc-x", ""]);
  });
});

describe("the VAT of the lines (#385)", () => {
  const vat: EntryVat = {
    input: "4710", output: "4720",
    codes: [{ id: "out18", side: "output", label: "" }, { id: "out8", side: "output", label: "" }, { id: "in18", side: "input", label: "" }],
  };
  const l = (key: number, account: string, debit: string | null, credit: string | null, code?: string): EntryLine => ({ key, account, debit, credit, vat: code });
  // The sale of the issue: 1.000,47 + 18% = 1.180,55
  const sale = (code?: string) => [l(0, "2650", "1180.55", null), l(1, "7010", null, "1000.47"), l(2, "4720", null, "180.08", code)];
  const saved = (rows: EntryLine[], partnerId: string | null = null) =>
    toDraft({ draftId: null, companyId: COMPANY, entryDate: "2026-10-05", description: "x", lines: rows, vat, partnerId })
      .lines.map((x) => `${x.accountId} ${x.vatCodeId ?? "-"} ${x.vatRole ?? "-"} ${x.partnerId ?? "-"}`);

  it("asks for the code of a line on a VAT account, then the income beside it is its taxable amount", () => {
    expect(vatNeed(sale(), vat, null)).toBe("code");
    expect(vatNeed(sale("out18"), vat, null)).toBeNull();
    expect(saved(sale("out18"))).toEqual(["2650 - - -", "7010 out18 base -", "4720 out18 tax -"]);
  });

  it("refuses a purchase code on the sales VAT account, as if none was chosen", () => {
    expect(vatNeed(sale("in18"), vat, null)).toBe("code");
    expect(saved(sale("in18"))).toEqual(["2650 - - -", "7010 - - -", "4720 - - -"]);
  });

  it("with two codes, each amount says which VAT it has", () => {
    const rows = [l(0, "2650", "226", null), l(1, "7010", null, "100"), l(2, "7020", null, "100"), l(3, "4720", null, "18", "out18"), l(4, "4720", null, "8", "out8")];
    expect(vatNeed(rows, vat, null)).toBe("base");
    rows[1].vat = "out18"; rows[2].vat = "out18";
    expect(vatNeed(rows, vat, null)).toBe("base"); // nothing has the 8%
    rows[2].vat = "out8";
    expect(vatNeed(rows, vat, null)).toBeNull();
    expect(saved(rows)).toEqual(["2650 - - -", "7010 out18 base -", "7020 out8 base -", "4720 out18 tax -", "4720 out8 tax -"]);
  });

  it("an amount can be left out of the VAT, but not all of them", () => {
    const rows = [l(0, "2650", "168", null), l(1, "7010", null, "100"), l(2, "7090", null, "50", NO_VAT), l(3, "4720", null, "18", "out18")];
    expect(vatNeed(rows, vat, null)).toBeNull();
    expect(saved(rows)[2]).toBe("7090 - - -");
    rows[1].vat = NO_VAT;
    expect(vatNeed(rows, vat, null)).toBe("base");
  });

  it("a purchase needs its supplier, and the supplier is on every line; a sale's customer is optional", () => {
    const buy = [l(0, "6600", "100", null), l(1, "4710", "18", null, "in18"), l(2, "2650", null, "118")];
    expect(partnerSide(buy, vat)).toBe("input");
    expect(vatNeed(buy, vat, null)).toBe("supplier");
    expect(vatNeed(buy, vat, "s1")).toBeNull();
    expect(saved(buy, "s1")).toEqual(["6600 in18 base s1", "4710 in18 tax s1", "2650 - - s1"]);
    expect(partnerSide(sale("out18"), vat)).toBe("output");
  });

  it("a VAT payment has no code, no taxable amount and no partner", () => {
    const pay = [l(0, "4720", "180.08", null, PAYMENT), l(1, "2610", null, "180.08")];
    expect(lineVats(pay, vat)).toEqual([{ kind: "tax", side: "output", codeId: null, payment: true }, null]);
    expect(vatNeed(pay, vat, null)).toBeNull();
    expect(saved(pay, "s1")).toEqual(["4720 - - -", "2610 - - -"]);
  });

  it("asks nothing without VAT: another entry, or a company that isn't registered", () => {
    expect(vatNeed(lines, vat, null)).toBeNull();
    expect(vatNeed(sale(), null, null)).toBeNull();
  });
});

describe("saveAndPostEntry", () => {
  it("saves the draft, then posts that draft", async () => {
    const a = actions();
    expect(await saveAndPostEntry(draft(), a)).toEqual({ ok: true, draftId: "draft-1", entryId: "entry-1" });
    expect(a.saveDraft).toHaveBeenCalledExactlyOnceWith(draft());
    expect(a.postDraft).toHaveBeenCalledExactlyOnceWith({ draftId: "draft-1" });
    expect(a.rejectDraft).not.toHaveBeenCalled();
  });

  it("doesn't post when the save is refused (KX001 unbalanced, for example)", async () => {
    const a = actions({ saveDraft: vi.fn(async () => ({ ok: false, code: "KX001" }) as const) });
    expect(await saveAndPostEntry(draft(), a)).toEqual({ ok: false, code: "KX001", draftId: null });
    expect(a.postDraft).not.toHaveBeenCalled();
  });

  it("rejects the saved draft when the database refuses the post, so no stale draft is left", async () => {
    for (const code of ["KX004", "KX001", "KX006"] as const) {
      const a = actions({ postDraft: vi.fn(async () => ({ ok: false, code }) as const) });
      expect(await saveAndPostEntry(draft(), a)).toEqual({ ok: false, code, draftId: null });
      expect(a.rejectDraft).toHaveBeenCalledExactlyOnceWith({ draftId: "draft-1" });
    }
  });

  it("keeps the draft when the reject fails too, so the next try updates it instead of adding one", async () => {
    const a = actions({
      postDraft: vi.fn(async () => ({ ok: false, code: "KX004" }) as const),
      rejectDraft: vi.fn(async () => ({ ok: false, code: "failed" }) as const),
    });
    expect(await saveAndPostEntry(draft(), a)).toEqual({ ok: false, code: "KX004", draftId: "draft-1" });
  });

  it("keeps the draft id when the answer is lost, and the retry saves the same draft (KX010 if it did post)", async () => {
    const lost = actions({ postDraft: vi.fn(async () => ({ ok: false, code: "failed" }) as const) });
    expect(await saveAndPostEntry(draft(), lost)).toEqual({ ok: false, code: "failed", draftId: "draft-1" });
    expect(lost.rejectDraft).not.toHaveBeenCalled();

    const retry = actions({ saveDraft: vi.fn(async () => ({ ok: false, code: "KX010" }) as const) });
    expect(await saveAndPostEntry(draft("draft-1"), retry)).toEqual({ ok: false, code: "KX010", draftId: "draft-1" });
    expect(retry.saveDraft).toHaveBeenCalledExactlyOnceWith(draft("draft-1"));
    expect(retry.postDraft).not.toHaveBeenCalled();
  });

  it("doesn't reject a draft whose post says KX010: it is posted already", async () => {
    const a = actions({ postDraft: vi.fn(async () => ({ ok: false, code: "KX010" }) as const) });
    expect(await saveAndPostEntry(draft(), a)).toEqual({ ok: false, code: "KX010", draftId: "draft-1" });
    expect(a.rejectDraft).not.toHaveBeenCalled();
  });

  it("turns a thrown error (a lost connection) into 'failed' and keeps what it knows", async () => {
    const a = actions({ postDraft: vi.fn(async () => { throw new Error("network"); }) });
    expect(await saveAndPostEntry(draft(), a)).toEqual({ ok: false, code: "failed", draftId: "draft-1" });
  });
});
