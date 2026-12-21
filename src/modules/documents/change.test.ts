// "Ndrysho" (#214): which drafts the plain form can correct, what it starts from, and what is saved.
import { beforeEach, describe, expect, it, vi } from "vitest";

const D = "22222222-2222-4222-8222-222222222222";
let row: Record<string, unknown> | null;
const savePlainDraft = vi.fn(async () => ({ ok: true, data: { draftId: D } }));
const filters: unknown[][] = [];
const chain = {
  select: () => chain,
  eq: (...args: unknown[]) => { filters.push(args); return chain; },
  maybeSingle: async () => ({ data: row, error: null }),
};
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ from: () => chain }) }));
vi.mock("../ledger", () => ({ savePlainDraft }));
vi.mock("../ledger/queries", () => ({ getPlainFormData: async () => ({ lists: true }), getPostingAccounts: async () => new Map([["payables", "acc-4010"]]) }));

const { getDraftToChange, isChangeable, toDraftToChange } = await import("./change");
const { changeDraft } = await import("./change-actions");

const accounts = new Map([["cash", "acc-cash"], ["bank", "acc-bank"], ["payables", "acc-4010"]]);
const bill = {
  id: D, description: "Druri Plus 12", entry_date: "2026-12-03", category_id: "cat1", unbalanced_reason: null,
  ai_fields: { fields: { supplier_name: "Druri Plus", total_gross: "118.00" } }, partner: null,
  lines: [
    { account_id: "acc-6600", debit: "100.00", credit: "0.00", vat_code_id: "v18" },
    { account_id: "acc-4710", debit: "18.00", credit: "0.00", vat_code_id: "v18" },
    { account_id: "acc-4010", debit: "0.00", credit: "118.00", vat_code_id: null },
  ],
};

beforeEach(() => {
  filters.length = 0;
  savePlainDraft.mockClear();
  row = { description: "Druri Plus 12", company_id: "c1", partner_id: "p1", document_id: "doc1", unbalanced_reason: null };
});

describe("isChangeable", () => {
  it("takes a bill with one VAT rate or none, and one whose amounts weren't read", () => {
    expect(isChangeable(null, ["in_18", "in_18", null])).toBe(true);
    expect(isChangeable(null, [null, null])).toBe(true);
    for (const reason of ["amounts_missing", "totals_mismatch", "unknown_vat_rate"]) expect(isChangeable(reason, [])).toBe(true);
  });
  it("doesn't take a bill with two rates, nor what isn't a purchase with one total", () => {
    expect(isChangeable(null, ["in_18", "in_8", null])).toBe(false);
    // Totals that didn't match leave no lines, but the VAT summary the AI read still has both rates.
    const both = [{ vat_rate: "18", net: "100.00" }, { vat_rate: "8", net: "50.00" }];
    expect(isChangeable("totals_mismatch", [], both)).toBe(false);
    expect(isChangeable("totals_mismatch", [], [{ vat_rate: "18" }, { vat_rate: " 18 " }])).toBe(true);
    expect(isChangeable("totals_mismatch", [], "not a list")).toBe(true);
    for (const reason of ["z_report_not_supported", "negative_amounts", "own_invoice", "something_new"]) expect(isChangeable(reason, [])).toBe(false);
  });
});

describe("the rates on the bill's lines", () => {
  const closed = (lineItems: unknown, totals: unknown = []) => !isChangeable("totals_mismatch", [], totals, lineItems);
  it("close the form when there are two, with no VAT summary or with one that shows only one", () => {
    const both = [{ vat_rate: "18" }, { vat_rate: "18" }, { vat_rate: "8" }];
    for (const totals of [[], null, undefined, [{ vat_rate: "18" }]]) expect(closed(both, totals)).toBe(true);
    expect(closed([{ vat_rate: "8" }], [{ vat_rate: "18" }])).toBe(true);
    // 0 counts, as in the VAT summary: the form would put 18% on the part without VAT.
    expect(closed([{ vat_rate: "18" }, { vat_rate: "0" }])).toBe(true);
    expect(closed([{ vat_rate: 18 }, { vat_rate: 0 }])).toBe(true);
  });
  it("leave it open when they are one rate, however it is written, or not shown", () => {
    expect(closed([{ vat_rate: "18" }, { vat_rate: "18.00" }, { vat_rate: 18 }, { vat_rate: " 18 " }], [{ vat_rate: "18.0" }])).toBe(false);
    expect(closed([{ vat_rate: "0" }, { vat_rate: "0.00" }, { vat_rate: 0 }])).toBe(false);
    expect(closed([{ vat_rate: "18" }, { vat_rate: null }, { vat_rate: "" }, {}, null, "8"])).toBe(false);
    for (const none of [[], null, undefined, "not a list", {}]) expect(closed(none)).toBe(false);
  });
});

describe("toDraftToChange", () => {
  it("starts from what the AI read: the total with VAT, the rate, the category and that it is still owed", () => {
    expect(toDraftToChange(bill, accounts)).toEqual({
      id: D, supplier: "Druri Plus", entryDate: "2026-12-03", amount: "118.00", categoryId: "cat1", vatCodeId: "v18", paidBy: "unpaid",
    });
  });
  it.each([["acc-cash", "cash"], ["acc-bank", "bank"], ["acc-other", null]])("reads how it was paid from %s", (account, paidBy) => {
    const lines = [bill.lines[0], { account_id: account, debit: "0.00", credit: "100.00", vat_code_id: null }];
    expect(toDraftToChange({ ...bill, lines }, accounts)?.paidBy).toBe(paidBy);
  });
  it("takes the printed total when there are no lines, and nothing when that isn't an amount", () => {
    const unread = (total_gross: unknown) => toDraftToChange({ ...bill, unbalanced_reason: "totals_mismatch", lines: [], ai_fields: { fields: { total_gross } } }, accounts);
    expect(unread("59.9")).toMatchObject({ amount: "59.90", vatCodeId: null, paidBy: null, supplier: "Druri Plus 12" });
    for (const bad of [null, "-5.00", "0.00", "1e5", 59.9]) expect(unread(bad)?.amount).toBeNull();
  });
  it("gives nothing for a bill with two rates in its VAT summary or on its printed lines", () => {
    const totals_by_rate = [{ vat_rate: "18", gross: "118.00" }, { vat_rate: "8", gross: "54.00" }];
    expect(toDraftToChange({ ...bill, unbalanced_reason: "totals_mismatch", lines: [], ai_fields: { fields: { total_gross: "172.00", totals_by_rate } } }, accounts)).toBeNull();
    const line_items = totals_by_rate;
    expect(toDraftToChange({ ...bill, unbalanced_reason: "totals_mismatch", lines: [], ai_fields: { fields: { total_gross: "172.00", totals_by_rate: [], line_items } } }, accounts)).toBeNull();
  });
});

describe("getDraftToChange", () => {
  const context = { db: { from: () => chain }, company: { id: "c1" } } as never;
  it("reads only a waiting AI draft of the open company", async () => {
    row = bill;
    expect(await getDraftToChange(context, D)).toMatchObject({ draft: { id: D, amount: "118.00" }, form: { lists: true } });
    expect(filters).toEqual([["company_id", "c1"], ["id", D], ["source", "ai"], ["status", "draft"]]);
  });
  it("gives nothing for an address that isn't a draft's, or a draft that isn't there", async () => {
    expect(await getDraftToChange(context, "../../x")).toBeNull();
    expect(filters).toEqual([]);
    row = null;
    expect(await getDraftToChange(context, D)).toBeNull();
  });
});

describe("changeDraft", () => {
  const answer = { draftId: D, entryDate: "2026-12-03", categoryId: "cat2", amount: "59.00", vatCodeId: null, paidBy: "bank" };

  it("keeps the draft's own company, supplier, text and document, whatever the browser sends", async () => {
    expect(await changeDraft({ ...answer, companyId: "other", documentId: null, partnerId: "other", description: "tjetër", source: "opening" })).toEqual({ ok: true, data: { draftId: D } });
    expect(savePlainDraft).toHaveBeenCalledWith({
      id: D, companyId: "c1", description: "Druri Plus 12", partnerId: "p1", documentId: "doc1",
      entryDate: "2026-12-03", categoryId: "cat2", amount: "59.00", vatCodeId: null, paidBy: "bank",
    });
  });
  it("saves nothing for an unknown draft (KX006), a Z report or no draft id", async () => {
    row = null;
    expect(await changeDraft(answer)).toEqual({ ok: false, code: "KX006" });
    row = { unbalanced_reason: "z_report_not_supported" };
    expect(await changeDraft(answer)).toEqual({ ok: false, code: "invalid" });
    row = { unbalanced_reason: "totals_mismatch", rates: [{ vat_rate: "18" }, { vat_rate: "8" }] };
    expect(await changeDraft(answer)).toEqual({ ok: false, code: "invalid" });
    row = { unbalanced_reason: "totals_mismatch", rates: [], line_items: [{ vat_rate: "18" }, { vat_rate: "8" }] };
    expect(await changeDraft(answer)).toEqual({ ok: false, code: "invalid" });
    expect(await changeDraft({ ...answer, draftId: null })).toEqual({ ok: false, code: "invalid" });
    expect(await changeDraft(null)).toEqual({ ok: false, code: "invalid" });
    expect(savePlainDraft).not.toHaveBeenCalled();
  });
});
