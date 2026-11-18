import { describe as group, expect, it } from "vitest";
import { FLOW_DIRECTION, checkPlainDraft, defaultVat, describe, vatChoices, type FormCategory, type PlainDraftInput } from "./plain-draft";

const vatCodes = ["in_18", "in_8", "in_vat_free", "in_invest_18", "out_18", "out_8", "out_exempt"].map((code) => ({ id: `v-${code}`, code }));
// As in the database: "in" is a purchase or an expense, "out" is a sale or income.
const categories: FormCategory[] = [
  { id: "rent", direction: "in", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "v-in_18" },
  { id: "equipment", direction: "in", labelSq: "Pajisje", labelEn: "Equipment", defaultVatCodeId: "v-in_invest_18" },
  { id: "sales", direction: "out", labelSq: "Shitje produktesh", labelEn: "Product sales", defaultVatCodeId: "v-out_18" },
];
const partners = [{ id: "p1", name: "Pronat Gashi SH.P.K." }];
const posting = { today: "2026-11-18", openMonths: ["2026-10", "2026-11"], sealedMonths: [{ month: "2026-09", sealedBy: "A" }] };
const data = { categories, vatCodes, posting, partners };
const rent: PlainDraftInput = {
  id: null,
  companyId: "COMP_02",
  entryDate: "18.11.2026",
  description: "Qiraja",
  categoryId: "rent",
  amount: "120.00",
  vatCodeId: "v-in_18",
  paidBy: "bank",
  partnerId: null,
  documentId: null,
};

group("directions", () => {
  it("maps money out to purchase categories and money in to sales, as in the database", () => {
    expect(FLOW_DIRECTION).toEqual({ moneyOut: "in", moneyIn: "out" });
  });
});

group("vatChoices and defaultVat", () => {
  it("offers 18%, 8% or none, with input codes for purchases and output codes for sales", () => {
    expect(vatChoices("in", vatCodes).map((c) => c.code)).toEqual(["in_18", "in_8", "in_vat_free"]);
    expect(vatChoices("out", vatCodes).map((c) => c.code)).toEqual(["out_18", "out_8", "out_exempt"]);
  });

  it("starts from the category's usual VAT code when it is a plain choice", () => {
    expect(defaultVat(categories[0], vatCodes)).toBe("v-in_18");
    expect(defaultVat(categories[1], vatCodes)).toBeNull();
    expect(defaultVat(undefined, vatCodes)).toBeNull();
  });
});

group("describe", () => {
  it("writes the category, and the supplier when there is one", () => {
    expect(describe(categories[0], undefined)).toBe("Qiraja");
    expect(describe(categories[0], partners[0])).toBe("Qiraja · Pronat Gashi SH.P.K.");
  });
});

group("checkPlainDraft", () => {
  it("accepts a rent paid from the bank this month", () => {
    expect(checkPlainDraft(rent, data)).toMatchObject({ ok: true, date: { kind: "ok", date: "2026-11-18" } });
  });

  it("accepts last month, with the date guard's warning", () => {
    expect(checkPlainDraft({ ...rent, entryDate: "20.10.2026" }, data)).toMatchObject({ ok: true, date: { kind: "previous" } });
  });

  it.each([
    [{ categoryId: "" }, "category"],
    [{ amount: "0.00" }, "amount"],
    [{ amount: "-5.00" }, "amount"],
    [{ amount: "1,5" }, "amount"],
    [{ amount: "10000000000000000.00" }, "amount"],
    [{ vatCodeId: "v-out_18" }, "vat"],
    [{ vatCodeId: "v-in_invest_18" }, "vat"],
    [{ partnerId: "someone-else" }, "partner"],
    [{ entryDate: "30.09.2026" }, "sealed"],
    [{ entryDate: "31.11.2026" }, "date"],
    [{ entryDate: "10.02.2026" }, "date"],
    [{ paidBy: "card" as never }, "paidBy"],
  ])("refuses %o: %s", (change, problem) => {
    expect(checkPlainDraft({ ...rent, ...change }, data)).toEqual({ ok: false, problem });
  });

  it("allows no VAT and no supplier", () => {
    expect(checkPlainDraft({ ...rent, vatCodeId: null, partnerId: null }, data).ok).toBe(true);
  });

  it("takes a sale with output VAT", () => {
    expect(checkPlainDraft({ ...rent, categoryId: "sales", vatCodeId: "v-out_18", paidBy: "cash" }, data).ok).toBe(true);
    expect(checkPlainDraft({ ...rent, categoryId: "sales", vatCodeId: "v-in_18" }, data)).toEqual({ ok: false, problem: "vat" });
  });
});
