import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { DB_ERROR_CODES, LOCAL_ERROR_CODES, errorMessageKey, fromDbError } from "./errors";
import { parseDraft, parseDraftId, parsePlainDraft, toDbDraft } from "./schema";
import { CASH, COMPANY, EXPENSE, IN_18, PARTNER, uid } from "./test-data";

const line = (over: Record<string, unknown> = {}) => ({ accountId: EXPENSE, debit: "100.00", credit: "0.00", ...over });
const draft = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY,
  entryDate: "2026-11-18",
  description: "Qiraja për nëntor",
  source: "manual",
  lines: [line(), line({ accountId: CASH, debit: "0.00", credit: "100.00" })],
  ...over,
});

describe("parseDraft", () => {
  it("accepts a balanced draft and fills in the defaults", () => {
    const parsed = parseDraft(draft());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toMatchObject({ id: null, partnerId: null, categoryId: null, documentId: null, entryDate: "2026-11-18" });
    expect(parsed.data.lines[0]).toMatchObject({ partnerId: null, description: null, vatCodeId: null, vatRole: null });
  });

  it("writes amounts with two decimals and reads a local date", () => {
    const parsed = parseDraft(draft({ entryDate: "18.11.2026", lines: [line({ debit: "120.5" }), line({ accountId: CASH, debit: "0", credit: "120.50" })] }));
    expect(parsed.ok && parsed.data.lines.map((l) => [l.debit, l.credit])).toEqual([["120.50", "0.00"], ["0.00", "120.50"]]);
    expect(parsed.ok && parsed.data.entryDate).toBe("2026-11-18");
  });

  it("checks debit = credit in integer cents (KX001), with at least 2 lines (KX002)", () => {
    expect(parseDraft(draft({ lines: [line(), line({ accountId: CASH, debit: "0.00", credit: "99.99" })] }))).toEqual({ ok: false, code: "KX001" });
    expect(parseDraft(draft({ lines: [line()] }))).toEqual({ ok: false, code: "KX002" });
    expect(parseDraft(draft({ lines: [] }))).toEqual({ ok: false, code: "KX002" });
  });

  it("sums 0,10 + 0,20 exactly: a float would say 0.30000000000000004", () => {
    const lines = [line({ debit: "0.10" }), line({ debit: "0.20" }), line({ accountId: CASH, debit: "0.00", credit: "0.30" })];
    expect(parseDraft(draft({ lines })).ok).toBe(true);
  });

  it.each([
    ["both sides", { debit: "5.00", credit: "5.00" }],
    ["neither side", { debit: "0.00", credit: "0.00" }],
    ["3 decimals", { debit: "1.234" }],
    ["a comma", { debit: "1,5" }],
    ["a negative", { debit: "-5.00" }],
    ["a number instead of a string", { debit: 5 }],
    ["an exponent", { debit: "1e3" }],
  ])("rejects a line with %s (KX007)", (_name, over) => {
    expect(parseDraft(draft({ lines: [line(over), line({ accountId: CASH, debit: "0.00", credit: "5.00" })] }))).toEqual({ ok: false, code: "KX007" });
  });

  it("rejects a bad shape as invalid", () => {
    for (const bad of [null, "x", [], draft({ source: "ai" }), draft({ companyId: "nope" }), draft({ entryDate: "2026-02-30" }), draft({ description: "  " }), draft({ lines: "x" })]) {
      expect(parseDraft(bad)).toEqual({ ok: false, code: "invalid" });
    }
  });

  it("wants the VAT code and the VAT role together", () => {
    const withCode = parseDraft(draft({ lines: [line({ vatCodeId: IN_18 }), line({ accountId: CASH, debit: "0.00", credit: "100.00" })] }));
    expect(withCode).toEqual({ ok: false, code: "invalid" });
    const both = parseDraft(draft({ lines: [line({ vatCodeId: IN_18, vatRole: "base" }), line({ accountId: CASH, debit: "0.00", credit: "100.00" })] }));
    expect(both.ok).toBe(true);
  });
});

describe("toDbDraft", () => {
  it("sends snake_case keys and the amounts as text", () => {
    const parsed = parseDraft(draft({ id: uid(77), partnerId: PARTNER }));
    if (!parsed.ok) throw new Error("not parsed");
    const db = toDbDraft(parsed.data);
    expect(db).toMatchObject({ id: uid(77), company_id: COMPANY, entry_date: "2026-11-18", source: "manual", partner_id: PARTNER });
    expect(db.lines[0]).toEqual({ account_id: EXPENSE, partner_id: null, debit: "100.00", credit: "0.00", description: null, vat_code_id: null, vat_role: null });
  });
});

describe("parsePlainDraft", () => {
  const plain = (over: Record<string, unknown> = {}) => ({
    companyId: COMPANY, entryDate: "2026-11-18", description: "Qiraja", categoryId: uid(5), amount: "118", vatCodeId: IN_18, paidBy: "cash", ...over,
  });

  it("reads the owner's answer", () => {
    const parsed = parsePlainDraft(plain());
    expect(parsed.ok && parsed.data).toMatchObject({ amount: "118.00", paidBy: "cash", vatCodeId: IN_18, partnerId: null, id: null });
  });

  it("rejects a zero or malformed amount (KX007) and an unknown way of paying", () => {
    expect(parsePlainDraft(plain({ amount: "0" }))).toEqual({ ok: false, code: "KX007" });
    expect(parsePlainDraft(plain({ amount: "12,5" }))).toEqual({ ok: false, code: "KX007" });
    expect(parsePlainDraft(plain({ paidBy: "card" }))).toEqual({ ok: false, code: "invalid" });
    expect(parsePlainDraft(plain({ categoryId: undefined }))).toEqual({ ok: false, code: "invalid" });
  });
});

describe("parseDraftId", () => {
  it("wants a uuid", () => {
    expect(parseDraftId({ draftId: uid(9) })).toEqual({ ok: true, data: { draftId: uid(9) } });
    expect(parseDraftId({ draftId: "draft-4" })).toEqual({ ok: false, code: "invalid" });
    expect(parseDraftId(undefined)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("error codes", () => {
  it("takes the code from the database message and hides anything else", () => {
    expect(fromDbError({ message: "KX010" })).toBe("KX010");
    expect(fromDbError({ message: "KX029" })).toBe("KX029");
    expect(fromDbError({ message: "KX030" })).toBe("KX030");
    expect(fromDbError({ message: "KX006: not allowed" })).toBe("KX006");
    expect(fromDbError({ message: "KX999" })).toBe("failed");
    expect(fromDbError({ message: 'relation "entry_drafts" does not exist' })).toBe("failed");
    expect(fromDbError(null)).toBe("failed");
  });

  it("has a message in Albanian and in English for every code", () => {
    for (const code of [...DB_ERROR_CODES, ...LOCAL_ERROR_CODES]) {
      const key = errorMessageKey(code);
      expect(sq).toHaveProperty([key]);
      expect(en).toHaveProperty([key]);
    }
  });
});
