import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { explainRefusal, invoiceStatus, overdue, parsePayment, paymentErrorKey, type PaymentErrorCode } from "./payment";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const input = (over: Record<string, unknown> = {}) => ({
  companyId: id(1), invoiceId: id(2), requestId: id(3), amount: "50.5", paidOn: "2026-11-29", method: "bank", ...over,
});
const cents = (value: number) => BigInt(value);

describe("parsePayment", () => {
  it("reads a payment and writes the amount with two decimals", () => {
    expect(parsePayment(input())).toEqual({ ok: true, data: { ...input(), amount: "50.50" } });
    expect(parsePayment(input({ method: "cash" }))).toMatchObject({ ok: true, data: { method: "cash" } });
  });

  it("refuses an amount that is not above zero with at most 2 decimals", () => {
    for (const amount of ["0", "0.00", "-1.00", "1.005", "1,50", "abc", "", null, 12.5]) {
      expect(parsePayment(input({ amount }))).toEqual({ ok: false, code: "amount" });
    }
  });

  it("refuses a date that does not exist", () => {
    for (const paidOn of ["2026-02-30", "", "sot", null]) {
      expect(parsePayment(input({ paidOn }))).toEqual({ ok: false, code: "date" });
    }
  });

  it("refuses ids that are not ids, an unknown method and a non-object", () => {
    for (const bad of [{ companyId: "x" }, { invoiceId: "" }, { requestId: null }, { method: "card" }]) {
      expect(parsePayment(input(bad))).toEqual({ ok: false, code: "invalid" });
    }
    expect(parsePayment(null)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("invoiceStatus", () => {
  it("is open, partly paid or paid, from what is paid and what is left", () => {
    expect(invoiceStatus({ amountPaid: cents(0), amountOpen: cents(11800) })).toBe("open");
    expect(invoiceStatus({ amountPaid: cents(1), amountOpen: cents(11799) })).toBe("partlyPaid");
    expect(invoiceStatus({ amountPaid: cents(11800), amountOpen: cents(0) })).toBe("paid");
  });
});

describe("overdue", () => {
  it("sums what is still open after the due date and counts each customer once", () => {
    const row = (partnerId: string, dueDate: string | null, open: number) => ({ partnerId, dueDate, amountOpen: cents(open) });
    expect(overdue([
      row("a", "2026-11-01", 1000),
      row("a", "2026-11-28", 1),
      row("b", "2026-11-29", 500),
      row("c", "2026-10-01", 0),
      row("d", null, 700),
    ], "2026-11-29")).toEqual({ amount: cents(1001), customers: 1 });
  });
});

describe("explainRefusal", () => {
  const invoice = { issueDate: "2026-11-10", amountOpen: cents(5000) };

  it("says why the database refused the amount or the date (KX007)", () => {
    expect(explainRefusal("KX007", { amount: "50.01", paidOn: "2026-11-11" }, invoice)).toBe("tooMuch");
    expect(explainRefusal("KX007", { amount: "1.00", paidOn: "2026-11-09" }, invoice)).toBe("beforeIssue");
    expect(explainRefusal("KX007", { amount: "1.00", paidOn: "2026-11-10" }, { ...invoice, amountOpen: cents(0) })).toBe("alreadyPaid");
    expect(explainRefusal("KX007", { amount: "1.00", paidOn: "2026-11-11" }, invoice)).toBe("KX007");
  });

  it("leaves every other code as it is", () => {
    expect(explainRefusal("KX004", { amount: "99.00", paidOn: "2026-11-01" }, invoice)).toBe("KX004");
  });
});

describe("the texts", () => {
  const codes: PaymentErrorCode[] = [
    "amount", "date", "tooMuch", "beforeIssue", "notOpen", "alreadyPaid", "companyChanged",
    "KX003", "KX004", "KX005", "KX006", "KX007", "KX010", "KX013", "signedOut", "invalid", "failed",
  ];

  it("have a plain message for every refusal, in both languages", () => {
    for (const messages of [sq, en] as Record<string, string>[]) {
      for (const code of codes) expect(messages[paymentErrorKey(code)], code).toBeTruthy();
    }
  });

  it("have the same invoice and payment keys in both languages", () => {
    const keys = (m: object) => Object.keys(m).filter((k) => /^(payment|invoiceList)\./.test(k)).sort();
    expect(keys(en)).toEqual(keys(sq));
    expect(keys(sq).length).toBeGreaterThan(0);
  });
});
