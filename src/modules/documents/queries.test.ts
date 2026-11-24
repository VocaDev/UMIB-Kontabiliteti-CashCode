import { expect, it, vi } from "vitest";

vi.mock("./store", () => ({ store: {} }));
vi.mock("../ledger/queries", () => ({ getPostingAccounts: vi.fn() }));
const { toPrefill } = await import("./queries");

const posting = new Map([["cash", "acc-cash"], ["bank", "acc-bank"], ["payables", "acc-ap"], ["receivables", "acc-ar"]] as const);
const draft = {
  id: "d1", category_id: "cat-rent", partner_id: "p1", entry_date: "2026-11-03", document_id: "doc1",
  category: { direction: "in" as const },
  lines: [
    { account_id: "acc-rent", debit: "100.00", credit: "0.00", vat_code_id: "v-in18" },
    { account_id: "acc-vat", debit: "18.00", credit: "0.00", vat_code_id: "v-in18" },
    { account_id: "acc-ap", debit: "0.00", credit: "118.00", vat_code_id: null },
  ],
};

it("reads a purchase back: the total with VAT, its VAT code and how it was paid", () => {
  expect(toPrefill(draft, posting)).toEqual({
    direction: "in",
    initial: {
      draftId: "d1", categoryId: "cat-rent", partnerId: "p1", amount: "118.00", vatCodeId: "v-in18",
      entryDate: "2026-11-03", paidBy: "unpaid", documentId: "doc1",
    },
  });
});

it("reads a sale paid into the bank from its debit side", () => {
  const sale = {
    ...draft, category: { direction: "out" as const },
    lines: [
      { account_id: "acc-bank", debit: "59.00", credit: "0.00", vat_code_id: null },
      { account_id: "acc-sales", debit: "0.00", credit: "50.00", vat_code_id: "v-out18" },
      { account_id: "acc-vat", debit: "0.00", credit: "9.00", vat_code_id: "v-out18" },
    ],
  };
  expect(toPrefill(sale, posting)).toMatchObject({ direction: "out", initial: { amount: "59.00", paidBy: "bank", vatCodeId: "v-out18" } });
});

it("leaves the amount, VAT and payment empty when the AI read no lines, and the category to pick", () => {
  expect(toPrefill({ ...draft, category_id: null, category: null, lines: [] }, posting)).toMatchObject({
    direction: "in",
    initial: { categoryId: "", amount: null, vatCodeId: null, paidBy: null },
  });
});
