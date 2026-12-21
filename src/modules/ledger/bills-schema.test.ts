import { describe, expect, it } from "vitest";
import { billTotals, parseBillPayment, parseUnpaidBill, splitGross } from "./bills-schema";
import { COMPANY, EXPENSE, IN_18, PARTNER, uid } from "./test-data";

const bill = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, categoryId: EXPENSE, partnerId: PARTNER, number: " F-77 ", issueDate: "26.11.2026",
  gross: "118", vatCodeId: IN_18, description: "Qiraja · Pronat Gashi", ...over,
});

describe("parseUnpaidBill", () => {
  it("takes the supplier, the bill number and the total with VAT", () => {
    expect(parseUnpaidBill(bill())).toEqual({ ok: true, data: { ...bill(), number: "F-77", issueDate: "2026-11-26", gross: "118.00" } });
    expect(parseUnpaidBill(bill({ vatCodeId: null }))).toMatchObject({ ok: true, data: { vatCodeId: null } });
  });
  it("takes the document the bill is typed from (#389), and refuses an id that isn't one", () => {
    const documentId = "22222222-2222-4222-8222-222222222222";
    expect(parseUnpaidBill(bill({ documentId }))).toMatchObject({ ok: true, data: { documentId } });
    expect(parseUnpaidBill(bill({ documentId: "doc-1" }))).toEqual({ ok: false, code: "invalid" });
  });
  it("needs a supplier, a number, a date and a description", () => {
    for (const over of [{ partnerId: null }, { number: "  " }, { number: "x".repeat(41) }, { issueDate: "31.02.2026" }, { description: "" }, { vatCodeId: "18" }]) {
      expect(parseUnpaidBill(bill(over))).toEqual({ ok: false, code: "invalid" });
    }
  });
  it("refuses an amount that isn't above zero or has more than 2 decimals (KX007)", () => {
    for (const gross of ["0", "0.00", "-5", "1.005", "abc", 12]) expect(parseUnpaidBill(bill({ gross }))).toEqual({ ok: false, code: "KX007" });
  });
});

describe("parseBillPayment", () => {
  const pay = { companyId: COMPANY, invoiceId: uid(70), method: "bank", amount: "20.00", paidOn: "2026-11-26", requestId: uid(71) };
  it("takes cash or bank and a request id", () => {
    expect(parseBillPayment(pay)).toEqual({ ok: true, data: pay });
    expect(parseBillPayment({ ...pay, method: "card" })).toEqual({ ok: false, code: "invalid" });
    expect(parseBillPayment({ ...pay, requestId: undefined })).toEqual({ ok: false, code: "invalid" });
    for (const amount of ["0.00", "-1", "1.234", "10000000000000000"]) {
      expect(parseBillPayment({ ...pay, amount })).toEqual({ ok: false, code: "KX007" });
    }
  });
});

describe("splitGross: the net of a total, as post_invoice will post it (B38)", () => {
  const c = (n: number) => BigInt(n);
  it("118.00 at 18% is 100.00 + 18.00; 11.80 is 10.00 + 1.80; 54.00 at 8% is 50.00 + 4.00", () => {
    expect(splitGross(c(11800), c(1800))).toEqual({ net: c(10000), vat: c(1800), gross: c(11800), exact: true });
    expect(splitGross(c(1180), c(1800))).toEqual({ net: c(1000), vat: c(180), gross: c(1180), exact: true });
    expect(splitGross(c(5400), c(800))).toEqual({ net: c(5000), vat: c(400), gross: c(5400), exact: true });
  });
  it("finds the net next to the plain division when rounding needs it, and says so when none fits", () => {
    // 100.01 = 84.75 + 15.26; 100.00 has no net at 18% (84.74 gives 99.99, 84.75 gives 100.01).
    expect(splitGross(c(10001), c(1800))).toMatchObject({ net: c(8475), vat: c(1526), exact: true });
    expect(splitGross(c(10000), c(1800))).toMatchObject({ exact: false });
    expect(splitGross(c(10000), null)).toEqual({ net: c(10000), vat: c(0), gross: c(10000), exact: true });
  });
  it("every total it calls exact gives back that total", () => {
    for (let g = 1; g <= 20000; g += 7) {
      const s = splitGross(c(g), c(1800));
      if (s.exact) expect(s.net + s.vat).toBe(c(g));
      expect(billTotals(s.net, c(1800)).gross).toBe(s.gross);
    }
  });
});

describe("billTotals: the VAT as post_invoice computes it, half up", () => {
  it("84.75 at 18 % is 15.26 (15.255), 9.99 at 8 % is 0.80, and no rate is no VAT", () => {
    expect(billTotals(BigInt(8475), BigInt(1800))).toEqual({ net: BigInt(8475), vat: BigInt(1526), gross: BigInt(10001) });
    expect(billTotals(BigInt(999), BigInt(800))).toEqual({ net: BigInt(999), vat: BigInt(80), gross: BigInt(1079) });
    expect(billTotals(BigInt(5000), null)).toEqual({ net: BigInt(5000), vat: BigInt(0), gross: BigInt(5000) });
  });
});
