import { describe as group, expect, it } from "vitest";
import { FLOW_DIRECTION, checkPlainDraft, billPreview, checkUnpaidBill, checkUnpaidSale, defaultVat, describe, isCustomer, needsSupplier, saveAndPost, toUnpaidBill, toUnpaidSale, vatChoices, type FormCategory, type PlainDraftInput } from "./plain-draft";

const vatCodes = ["in_18", "in_8", "in_vat_free", "in_invest_18", "in_invest_8", "out_18", "out_8", "out_exempt"].map((code) => ({ id: `v-${code}`, code }));
// As in the database: "in" is a purchase or an expense, "out" is a sale or income.
const categories: FormCategory[] = [
  { id: "rent", direction: "in", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "v-in_18" },
  { id: "equipment", direction: "in", labelSq: "Pajisje", labelEn: "Equipment", defaultVatCodeId: "v-in_invest_18" },
  { id: "sales", direction: "out", labelSq: "Shitje produktesh", labelEn: "Product sales", defaultVatCodeId: "v-out_18" },
];
const partners = [{ id: "p1", name: "Pronat Gashi SH.P.K." }];
const posting = { today: "2026-11-18", openMonths: ["2026-10", "2026-11"], sealedMonths: [{ month: "2026-09", sealedBy: "A" }] };
const data = { categories, vatCodes, posting, partners, vatRegistered: true };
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

  it("Pajisje and Automjete get the investment codes for 18% and 8%, and 'Jo' stays in_vat_free", () => {
    expect(vatChoices("in", vatCodes, categories[1]).map((c) => [c.code, c.rate])).toEqual([
      ["in_invest_18", "18"], ["in_invest_8", "8"], ["in_vat_free", "none"],
    ]);
    expect(vatChoices("in", vatCodes, categories[0]).map((c) => c.code)).toEqual(["in_18", "in_8", "in_vat_free"]);
  });

  it("starts from the category's usual VAT code when it is a plain choice", () => {
    expect(defaultVat(categories[0], vatCodes)).toBe("v-in_18");
    expect(defaultVat(categories[1], vatCodes)).toBe("v-in_invest_18");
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
    [{ amount: "0.00" }, "zeroAmount"],
    [{ amount: "-5.00" }, "amount"],
    [{ amount: "1,5" }, "amount"],
    [{ amount: "10000000000000000.00" }, "rangeAmount"],
    [{ vatCodeId: "v-out_18" }, "vat"],
    [{ vatCodeId: "v-in_invest_18" }, "vat"],
    [{ vatCodeId: null }, "vat"],
    [{ partnerId: "someone-else" }, "partner"],
    [{ entryDate: "30.09.2026" }, "sealed"],
    [{ entryDate: "31.11.2026" }, "date"],
    [{ entryDate: "10.02.2026" }, "date"],
    [{ paidBy: "card" as never }, "paidBy"],
  ])("refuses %o: %s", (change, problem) => {
    expect(checkPlainDraft({ ...rent, ...change }, data)).toEqual({ ok: false, problem });
  });

  it("takes 'Jo' as in_vat_free, with no supplier", () => {
    expect(checkPlainDraft({ ...rent, vatCodeId: "v-in_vat_free", partnerId: null }, data).ok).toBe(true);
  });

  it("takes the investment code for Pajisje, and refuses the ordinary 18% there", () => {
    const pajisje = { ...rent, categoryId: "equipment" };
    expect(checkPlainDraft({ ...pajisje, vatCodeId: "v-in_invest_18" }, data).ok).toBe(true);
    expect(checkPlainDraft({ ...pajisje, vatCodeId: "v-in_8" }, data)).toEqual({ ok: false, problem: "vat" });
  });

  it("a company that isn't VAT-registered sends no VAT code", () => {
    const plain = { ...data, vatRegistered: false };
    expect(checkPlainDraft({ ...rent, vatCodeId: null }, plain).ok).toBe(true);
    expect(checkPlainDraft(rent, plain)).toEqual({ ok: false, problem: "vat" });
  });

  it("takes a sale with output VAT", () => {
    expect(checkPlainDraft({ ...rent, categoryId: "sales", vatCodeId: "v-out_18", paidBy: "cash" }, data).ok).toBe(true);
    expect(checkPlainDraft({ ...rent, categoryId: "sales", vatCodeId: "v-out_exempt", paidBy: "cash" }, data).ok).toBe(true);
    expect(checkPlainDraft({ ...rent, categoryId: "sales", vatCodeId: "v-in_18" }, data)).toEqual({ ok: false, problem: "vat" });
  });

  it("takes a sale at 8% paid into the bank, as the income form sends it", () => {
    expect(checkPlainDraft({ ...rent, categoryId: "sales", vatCodeId: "v-out_8", paidBy: "bank" }, data).ok).toBe(true);
  });
});

group("saveAndPost", () => {
  function actions(postResults: ("ok" | "KX004" | "throw")[]) {
    const saves: (string | null)[] = [];
    let n = 0;
    return {
      saves,
      savePlainDraft: async (input: PlainDraftInput) => {
        saves.push(input.id);
        return { ok: true as const, data: { draftId: input.id ?? `d${++n}` } };
      },
      postDraft: async () => {
        const r = postResults.shift();
        if (r === "throw") throw new Error("offline");
        return r === "ok" ? { ok: true as const, data: { entryId: "e1" } } : { ok: false as const, code: "KX004" as const };
      },
    };
  }

  it("saves and posts", async () => {
    const a = actions(["ok"]);
    expect(await saveAndPost(rent, null, a)).toEqual({ ok: true, draftId: "d1", entryId: "e1" });
    expect(a.saves).toEqual([null]);
  });

  it("keeps the draft id when the post fails, and the retry saves into the same draft", async () => {
    const a = actions(["KX004", "throw", "ok"]);
    const first = await saveAndPost(rent, null, a);
    expect(first).toEqual({ ok: false, code: "KX004", draftId: "d1" });
    const second = await saveAndPost(rent, first.draftId, a);
    expect(second).toEqual({ ok: false, code: "failed", draftId: "d1" });
    expect(await saveAndPost(rent, second.draftId, a)).toEqual({ ok: true, draftId: "d1", entryId: "e1" });
    expect(a.saves).toEqual([null, "d1", "d1"]);
  });

  it("has no draft id when the first save fails", async () => {
    const a = { savePlainDraft: async () => ({ ok: false as const, code: "KX005" as const }), postDraft: async () => ({ ok: true as const, data: { entryId: "e" } }) };
    expect(await saveAndPost(rent, null, a)).toEqual({ ok: false, code: "KX005", draftId: null });
  });
});

group("an unpaid bill (#157, part C)", () => {
  const bill = { ...rent, paidBy: "unpaid" as const, partnerId: "p1" };
  it("needs the supplier and the bill number", () => {
    expect(checkUnpaidBill({ ...bill, partnerId: null }, "F-77")).toBe("supplier");
    expect(checkUnpaidBill(bill, "  ")).toBe("number");
    expect(checkUnpaidBill(bill, "F-77")).toBeNull();
  });
  it("sends the amount as the total with VAT, with the trimmed number (B38)", () => {
    expect(toUnpaidBill(bill, " F-77 ")).toEqual({
      companyId: bill.companyId, categoryId: bill.categoryId, partnerId: "p1", number: "F-77",
      issueDate: bill.entryDate, gross: bill.amount, vatCodeId: bill.vatCodeId, description: bill.description,
    });
  });

  it("shows 118.00 at 18% as net 100.00, VAT 18.00, total 118.00, and blocks a total no net can give", () => {
    const codes = [{ id: "v-in_18", code: "in_18", rate: "18" }];
    expect(billPreview({ amount: "118.00", vatCodeId: "v-in_18" }, codes)).toEqual({
      net: BigInt(10000), vat: BigInt(1800), gross: BigInt(11800), exact: true,
    });
    expect(checkUnpaidBill({ ...bill, amount: "118.00", vatCodeId: "v-in_18" }, "F-77", codes)).toBeNull();
    expect(checkUnpaidBill({ ...bill, amount: "100.00", vatCodeId: "v-in_18" }, "F-77", codes)).toBe("billTotal");
  });
});

group("a manual sale not paid yet (B95)", () => {
  const codes = [{ id: "v-out_18", code: "out_18", rate: "18" }, { id: "v-out_8", code: "out_8", rate: "8" }, { id: "v-out_exempt", code: "out_exempt", rate: "0" }];
  const sale = { ...rent, categoryId: "sales", description: "Shërbime", paidBy: "unpaid" as const, partnerId: "c1", amount: "118.00", vatCodeId: "v-out_18" };

  it("needs the customer, and a total that splits exactly at the rate", () => {
    expect(checkUnpaidSale({ ...sale, partnerId: null }, codes)).toBe("customer");
    expect(checkUnpaidSale(sale, codes)).toBeNull();
    expect(checkUnpaidSale({ ...sale, amount: "100.00" }, codes)).toBe("billTotal");
  });

  it("becomes a one-line sales invoice: 118.00 with 18% is a 100.00 line at the standard rate, no due date", () => {
    expect(toUnpaidSale(sale, "r1", codes)).toEqual({
      companyId: sale.companyId, requestId: "r1", customerId: "c1", categoryId: "sales", issueDate: sale.entryDate, dueDate: null,
      lines: [{ description: "Shërbime", net: "100.00", rateCode: "standard" }],
    });
  });

  it("8% is reduced, \"Jo\" is exempt, and a company without VAT sends no rate", () => {
    expect(toUnpaidSale({ ...sale, amount: "108.00", vatCodeId: "v-out_8" }, "r1", codes)?.lines).toEqual([{ description: "Shërbime", net: "100.00", rateCode: "reduced" }]);
    expect(toUnpaidSale({ ...sale, amount: "50.00", vatCodeId: "v-out_exempt" }, "r1", codes)?.lines).toEqual([{ description: "Shërbime", net: "50.00", rateCode: "exempt" }]);
    expect(toUnpaidSale({ ...sale, amount: "50.00", vatCodeId: null }, "r1", codes)?.lines).toEqual([{ description: "Shërbime", net: "50.00", rateCode: null }]);
  });

  it("sends nothing without a customer, for a total that doesn't split, or for a code that isn't a sale's", () => {
    expect(toUnpaidSale({ ...sale, partnerId: null }, "r1", codes)).toBeNull();
    expect(toUnpaidSale({ ...sale, amount: "100.00" }, "r1", codes)).toBeNull();
    expect(toUnpaidSale({ ...sale, vatCodeId: "v-in_18" }, "r1", [...codes, { id: "v-in_18", code: "in_18", rate: "18" }])).toBeNull();
  });

  it("lists customers and partners that are both, not suppliers", () => {
    expect(["customer", "both", "supplier", undefined].map((kind) => isCustomer({ id: "p", name: "P", kind }))).toEqual([true, true, false, true]);
  });
});

group("needsSupplier (#387)", () => {
  it("asks for the supplier as soon as the expense has VAT to deduct, and not without VAT or for a sale", () => {
    const needs = (categoryId: string, vatCodeId: string | null) => needsSupplier({ categoryId, vatCodeId }, data);
    expect(needs(rent.categoryId, "v-in_18")).toBe(true);
    expect(needs(rent.categoryId, "v-in_8")).toBe(true);
    expect(needs("equipment", "v-in_invest_18")).toBe(true);
    expect(needs(rent.categoryId, "v-in_vat_free")).toBe(false);
    expect(needs(rent.categoryId, null)).toBe(false);
    expect(needs("sales", "v-out_18")).toBe(false);
    expect(needs("", "v-in_18")).toBe(false);
  });
});
