import { describe, expect, it } from "vitest";
import { billTotals, parseBillPayment, parseUnpaidBill } from "./bills-schema";
import { COMPANY, EXPENSE, IN_18, PARTNER, uid } from "./test-data";

const bill = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, categoryId: EXPENSE, partnerId: PARTNER, number: " F-77 ", issueDate: "26.11.2026",
  net: "84.7", vatCodeId: IN_18, description: "Qiraja · Pronat Gashi", ...over,
});

describe("parseUnpaidBill", () => {
  it("takes the supplier, the bill number and the amount without VAT", () => {
    expect(parseUnpaidBill(bill())).toEqual({ ok: true, data: { ...bill(), number: "F-77", issueDate: "2026-11-26", net: "84.70" } });
    expect(parseUnpaidBill(bill({ vatCodeId: null }))).toMatchObject({ ok: true, data: { vatCodeId: null } });
  });
  it("needs a supplier, a number, a date and a description", () => {
    for (const over of [{ partnerId: null }, { number: "  " }, { number: "x".repeat(41) }, { issueDate: "31.02.2026" }, { description: "" }, { vatCodeId: "18" }]) {
      expect(parseUnpaidBill(bill(over))).toEqual({ ok: false, code: "invalid" });
    }
  });
  it("refuses an amount that isn't above zero or has more than 2 decimals (KX007)", () => {
    for (const net of ["0", "0.00", "-5", "1.005", "abc", 12]) expect(parseUnpaidBill(bill({ net }))).toEqual({ ok: false, code: "KX007" });
  });
});

describe("parseBillPayment", () => {
  const pay = { companyId: COMPANY, invoiceId: uid(70), method: "bank", paidOn: "2026-11-26", requestId: uid(71) };
  it("takes cash or bank and a request id", () => {
    expect(parseBillPayment(pay)).toEqual({ ok: true, data: pay });
    expect(parseBillPayment({ ...pay, method: "card" })).toEqual({ ok: false, code: "invalid" });
    expect(parseBillPayment({ ...pay, requestId: undefined })).toEqual({ ok: false, code: "invalid" });
  });
});

describe("billTotals: the VAT as post_invoice computes it, half up", () => {
  it("84.75 at 18 % is 15.26 (15.255), 9.99 at 8 % is 0.80, and no rate is no VAT", () => {
    expect(billTotals(BigInt(8475), BigInt(1800))).toEqual({ net: BigInt(8475), vat: BigInt(1526), gross: BigInt(10001) });
    expect(billTotals(BigInt(999), BigInt(800))).toEqual({ net: BigInt(999), vat: BigInt(80), gross: BigInt(1079) });
    expect(billTotals(BigInt(5000), null)).toEqual({ net: BigInt(5000), vat: BigInt(0), gross: BigInt(5000) });
  });
});
