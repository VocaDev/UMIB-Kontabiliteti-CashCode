import { describe, expect, it } from "vitest";
import { issueTotals, parseIssue } from "./issue";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const input = (over: Record<string, unknown> = {}) => ({
  companyId: id(1), requestId: id(2), customerId: id(3), categoryId: id(4), issueDate: "30.11.2026", dueDate: "15.12.2026",
  lines: [{ description: " Shërbime transporti ", net: "100", rateCode: "standard" }], ...over,
});

describe("parseIssue (B11)", () => {
  it("takes the customer, what was sold, the dates and the lines, with ISO dates and two-decimal amounts", () => {
    expect(parseIssue(input())).toEqual({ ok: true, data: {
      companyId: id(1), requestId: id(2), customerId: id(3), categoryId: id(4), issueDate: "2026-11-30", dueDate: "2026-12-15",
      lines: [{ description: "Shërbime transporti", net: "100.00", rateCode: "standard" }],
    } });
    expect(parseIssue(input({ dueDate: "" }))).toMatchObject({ ok: true, data: { dueDate: null } });
  });

  it("says what is missing: the customer, the lines, an amount, a due date before the invoice", () => {
    expect(parseIssue(input({ customerId: "" }))).toEqual({ ok: false, code: "customer" });
    expect(parseIssue(input({ lines: [] }))).toEqual({ ok: false, code: "lines" });
    expect(parseIssue(input({ lines: [{ description: "", net: "1", rateCode: null }] }))).toEqual({ ok: false, code: "lines" });
    expect(parseIssue(input({ lines: [{ description: "x", net: "1", rateCode: "card" }] }))).toEqual({ ok: false, code: "lines" });
    for (const net of ["0", "-5", "1.005", "abc"]) {
      expect(parseIssue(input({ lines: [{ description: "x", net, rateCode: null }] }))).toEqual({ ok: false, code: "KX007" });
    }
    expect(parseIssue(input({ dueDate: "29.11.2026" }))).toEqual({ ok: false, code: "dueDate" });
    expect(parseIssue(input({ dueDate: "31.02.2026" }))).toEqual({ ok: false, code: "dueDate" });
  });
});

describe("issueTotals: per line, as post_invoice computes them", () => {
  const rates = new Map([["standard", BigInt(1800)], ["reduced", BigInt(800)], ["exempt", BigInt(0)]]);
  it("100.00 at 18% is 118.00; 9.99 at 8% rounds 0.7992 up to 0.80; 0% adds nothing", () => {
    const t = issueTotals([
      { net: "100.00", rateCode: "standard" }, { net: "9.99", rateCode: "reduced" }, { net: "20.00", rateCode: "exempt" },
    ], rates);
    expect(t.lines.map((l) => l.vat)).toEqual([BigInt(1800), BigInt(80), BigInt(0)]);
    expect([t.net, t.vat, t.gross]).toEqual([BigInt(12999), BigInt(1880), BigInt(14879)]);
  });
  it("a company without VAT sends no rate, so no VAT", () => {
    expect(issueTotals([{ net: "118.00", rateCode: null }], rates).gross).toBe(BigInt(11800));
  });
});
