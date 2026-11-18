import { describe, expect, it } from "vitest";
import { checkPlainDraft, defaultVat, vatChoices, type FormCategory, type PlainDraftInput } from "./plain-draft";

const vatCodes = ["in_18", "in_8", "in_vat_free", "in_import_18", "out_18", "out_8", "out_exempt"].map((code) => ({ id: `v-${code}`, code }));
const categories: FormCategory[] = [
  { id: "rent", direction: "out", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "v-in_18" },
  { id: "import", direction: "out", labelSq: "Mall nga jashtë", labelEn: null, defaultVatCodeId: "v-in_import_18" },
  { id: "sales", direction: "in", labelSq: "Shitje me para në dorë", labelEn: "Cash sales", defaultVatCodeId: "v-out_18" },
];
const posting = { today: "2026-11-18", openMonths: ["2026-10", "2026-11"], sealedMonths: [{ month: "2026-09", sealedBy: "A" }] };
const data = { categories, vatCodes, posting, partners: [{ id: "p1", name: "KEDS" }] };
const rent: PlainDraftInput = {
  companyId: "COMP_02",
  source: "manual",
  direction: "out",
  categoryId: "rent",
  partnerId: null,
  gross: "120.00",
  vatCodeId: "v-in_18",
  entryDate: "18.11.2026",
  paidBy: "bank",
};

describe("vatChoices and defaultVat", () => {
  it("offers 18%, 8% or none, for purchases and for sales", () => {
    expect(vatChoices("out", vatCodes).map((c) => c.code)).toEqual(["in_18", "in_8", "in_vat_free"]);
    expect(vatChoices("in", vatCodes).map((c) => c.rate)).toEqual(["18", "8", "none"]);
  });

  it("starts from the category's usual VAT code when it is a plain choice", () => {
    expect(defaultVat(categories[0], vatCodes)).toBe("v-in_18");
    expect(defaultVat(categories[1], vatCodes)).toBeNull();
    expect(defaultVat(undefined, vatCodes)).toBeNull();
  });
});

describe("checkPlainDraft", () => {
  it("accepts a rent paid from the bank this month", () => {
    expect(checkPlainDraft(rent, data)).toMatchObject({ ok: true, date: { kind: "ok", date: "2026-11-18" } });
  });

  it("accepts last month, with the date guard's warning", () => {
    expect(checkPlainDraft({ ...rent, entryDate: "20.10.2026" }, data)).toMatchObject({ ok: true, date: { kind: "previous" } });
  });

  it.each([
    [{ categoryId: "" }, "category"],
    [{ categoryId: "sales" }, "category"],
    [{ gross: "0.00" }, "amount"],
    [{ gross: "-5.00" }, "amount"],
    [{ gross: "1,5" }, "amount"],
    [{ gross: "10000000000000000.00" }, "amount"],
    [{ vatCodeId: "v-out_18" }, "invalid"],
    [{ vatCodeId: "v-in_import_18" }, "invalid"],
    [{ partnerId: "someone-else" }, "invalid"],
    [{ entryDate: "30.09.2026" }, "sealed"],
    [{ entryDate: "31.11.2026" }, "date"],
    [{ entryDate: "10.02.2026" }, "date"],
    [{ paidBy: "card" as never }, "paidBy"],
  ])("refuses %o with %s", (change, code) => {
    expect(checkPlainDraft({ ...rent, ...change }, data)).toEqual({ ok: false, code });
  });

  it("allows no VAT and no supplier", () => {
    expect(checkPlainDraft({ ...rent, vatCodeId: null, partnerId: null }, data).ok).toBe(true);
  });

  it("takes cash in, but never as \"not paid yet\"", () => {
    const sale = { ...rent, direction: "in" as const, categoryId: "sales", vatCodeId: "v-out_18", paidBy: "cash" as const };
    expect(checkPlainDraft(sale, data).ok).toBe(true);
    expect(checkPlainDraft({ ...sale, paidBy: "unpaid" }, data)).toEqual({ ok: false, code: "paidBy" });
  });
});
