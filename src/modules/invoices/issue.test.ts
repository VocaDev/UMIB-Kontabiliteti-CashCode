import { describe, expect, it } from "vitest";
import { issueTotals, parseIssue, toThousandths } from "./issue";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const input = (over: Record<string, unknown> = {}) => ({
  companyId: id(1), requestId: id(2), customerId: id(3), categoryId: id(4), issueDate: "30.11.2026", dueDate: "15.12.2026",
  lines: [{ description: " Shërbime transporti ", quantity: "1", price: "100", rateCode: "standard" }], ...over,
});

describe("parseIssue (B11)", () => {
  it("takes the customer, what was sold, the dates and the lines, with ISO dates and two-decimal amounts", () => {
    expect(parseIssue(input())).toEqual({ ok: true, data: {
      companyId: id(1), requestId: id(2), customerId: id(3), categoryId: id(4), issueDate: "2026-11-30", dueDate: "2026-12-15",
      lines: [{ description: "Shërbime transporti", quantity: "1.000", price: "100.00", rateCode: "standard" }],
    } });
    expect(parseIssue(input({ dueDate: "" }))).toMatchObject({ ok: true, data: { dueDate: null } });
  });

  it("says what is missing: the customer, the lines, an amount, a due date before the invoice", () => {
    expect(parseIssue(input({ customerId: "" }))).toEqual({ ok: false, code: "customer" });
    expect(parseIssue(input({ lines: [] }))).toEqual({ ok: false, code: "lines" });
    expect(parseIssue(input({ lines: [{ description: "", quantity: "1", price: "1", rateCode: null }] }))).toEqual({ ok: false, code: "lines" });
    expect(parseIssue(input({ lines: [{ description: "x", quantity: "1", price: "1", rateCode: "card" }] }))).toEqual({ ok: false, code: "lines" });
    for (const price of ["0", "-5", "1.005", "abc"]) {
      expect(parseIssue(input({ lines: [{ description: "x", quantity: "1", price, rateCode: null }] }))).toEqual({ ok: false, code: "KX007" });
    }
    expect(parseIssue(input({ dueDate: "29.11.2026" }))).toEqual({ ok: false, code: "dueDate" });
    expect(parseIssue(input({ dueDate: "31.02.2026" }))).toEqual({ ok: false, code: "dueDate" });
  });
});

describe("issueTotals: per line, as post_invoice computes them", () => {
  const rates = new Map([["standard", BigInt(1800)], ["reduced", BigInt(800)], ["exempt", BigInt(0)]]);
  it("100.00 at 18% is 118.00; 9.99 at 8% rounds 0.7992 up to 0.80; 0% adds nothing", () => {
    const t = issueTotals([
      { quantity: "1", price: "100.00", rateCode: "standard" }, { quantity: "1", price: "9.99", rateCode: "reduced" }, { quantity: "1", price: "20.00", rateCode: "exempt" },
    ], rates);
    expect(t.lines.map((l) => l.vat)).toEqual([BigInt(1800), BigInt(80), BigInt(0)]);
    expect([t.net, t.vat, t.gross]).toEqual([BigInt(12999), BigInt(1880), BigInt(14879)]);
  });
  it("a company without VAT sends no rate, so no VAT", () => {
    expect(issueTotals([{ quantity: "1", price: "118.00", rateCode: null }], rates).gross).toBe(BigInt(11800));
  });
});

describe("quantity × price", () => {
  const rates = new Map([["standard", BigInt(1800)]]);
  it("takes up to three decimals, with a comma or a dot, and nothing else", () => {
    expect(["2", "2,5", "0.125", " 3 "].map(toThousandths)).toEqual([BigInt(2000), BigInt(2500), BigInt(125), BigInt(3000)]);
    for (const bad of ["", "0", "-1", "1,2345", "1.000,5", "dy"]) expect(toThousandths(bad)).toBeNull();
  });
  it("rounds the line to the cent, half up, before its VAT", () => {
    // 2.5 × 1.39 = 3.475 → 3.48; 18 % of 3.48 = 0.6264 → 0.63
    const t = issueTotals([{ quantity: "2,5", price: "1.39", rateCode: "standard" }], rates);
    expect([t.net, t.vat, t.gross]).toEqual([BigInt(348), BigInt(63), BigInt(411)]);
  });
  it("refuses a line without a quantity, and one worth less than a cent", () => {
    const line = (quantity: string, price: string) => parseIssue(input({ lines: [{ description: "x", quantity, price, rateCode: null }] }));
    expect(line("", "1")).toEqual({ ok: false, code: "lines" });
    expect(line("0,001", "0.01")).toEqual({ ok: false, code: "KX007" });
    expect(line("2,5", "4")).toMatchObject({ ok: true, data: { lines: [{ quantity: "2.500", price: "4.00" }] } });
  });
});
