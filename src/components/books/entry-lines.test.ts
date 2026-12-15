import { describe, expect, it, vi } from "vitest";
import { entryTotals, saveAndPostEntry, toDraft, type EntryActions, type EntryLine } from "./entry-lines";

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
