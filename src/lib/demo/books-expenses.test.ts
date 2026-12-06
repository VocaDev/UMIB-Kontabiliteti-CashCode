import { describe, expect, it } from "vitest";
import { cashBalance, expensesByCategory } from "./books";
import type { AccountBalance, AmountGroup, AmountLine } from "./types";

const line = (accountCode: string, amount: number): AmountLine => ({
  accountCode,
  nameSq: accountCode,
  nameEn: accountCode,
  amount: BigInt(amount),
});
const balance = (code: string, closing: number): AccountBalance => ({
  code,
  nameSq: code,
  nameEn: code,
  type: "asset",
  opening: BigInt(0),
  debit: BigInt(0),
  credit: BigInt(0),
  closing: BigInt(closing),
});

describe("expensesByCategory", () => {
  const lines = [
    line("6020", 40000),
    line("6200", 12000),
    line("6510", 3000),
    line("6010", 50000),
    line("6030", 7000),
    line("6100", 80000),
    line("6110", 15000),
    line("6999", 2500),
  ];
  const expenses: AmountGroup = { total: BigInt(209500), lines };

  it("returns 5 categories in the correct order", () => {
    const result = expensesByCategory(expenses);
    const keys = result.map((c) => c.key);
    expect(keys).toEqual(["rent", "electricity", "suppliers", "salaries", "other"]);
  });

  it("calculates totals per category", () => {
    const result = expensesByCategory(expenses);
    const totals = Object.fromEntries(result.map((c) => [c.key, c.total]));
    expect(totals["rent"]).toBe(BigInt(40000));
    expect(totals["electricity"]).toBe(BigInt(15000));
    expect(totals["suppliers"]).toBe(BigInt(57000));
    expect(totals["salaries"]).toBe(BigInt(95000));
    expect(totals["other"]).toBe(BigInt(2500));
  });

  it("groups lines by category preserving order", () => {
    const result = expensesByCategory(expenses);
    const map = Object.fromEntries(result.map((c) => [c.key, c.lines.map((l) => l.accountCode)]));
    expect(map["rent"]).toEqual(["6020"]);
    expect(map["electricity"]).toEqual(["6200", "6510"]);
    expect(map["suppliers"]).toEqual(["6010", "6030"]);
    expect(map["salaries"]).toEqual(["6100", "6110"]);
    expect(map["other"]).toEqual(["6999"]);
  });

  it("unassigned account goes to other", () => {
    const single: AmountGroup = { total: BigInt(900), lines: [line("6300", 900)] };
    const result = expensesByCategory(single);
    const totals = Object.fromEntries(result.map((c) => [c.key, c.total]));
    expect(totals["other"]).toBe(BigInt(900));
    const otherLines = result.find((c) => c.key === "other")!.lines;
    expect(otherLines).toHaveLength(1);
    expect(otherLines[0].accountCode).toBe("6300");
    expect(totals["rent"]).toBe(BigInt(0));
    expect(totals["electricity"]).toBe(BigInt(0));
    expect(totals["suppliers"]).toBe(BigInt(0));
    expect(totals["salaries"]).toBe(BigInt(0));
  });

  it("uses each line exactly once", () => {
    const result = expensesByCategory(expenses);
    const allLines = result.flatMap((c) => c.lines);
    expect(allLines).toHaveLength(lines.length);
    const sum = allLines.reduce((acc, l) => acc + l.amount, BigInt(0));
    expect(sum).toBe(BigInt(209500));
  });

  it("empty list yields five zero categories", () => {
    const result = expensesByCategory({ total: BigInt(0), lines: [] });
    const totals = Object.fromEntries(result.map((c) => [c.key, c.total]));
    expect(result).toHaveLength(5);
    expect(totals["rent"]).toBe(BigInt(0));
    expect(totals["electricity"]).toBe(BigInt(0));
    expect(totals["suppliers"]).toBe(BigInt(0));
    expect(totals["salaries"]).toBe(BigInt(0));
    expect(totals["other"]).toBe(BigInt(0));
  });
});

describe("cashBalance", () => {
  it("sums cash accounts", () => {
    const balances = [balance("2610", 100000), balance("2620", 25050), balance("2650", 500)];
    expect(cashBalance(balances)).toBe(BigInt(125550));
  });

  it("ignores non-cash accounts", () => {
    const balances = [balance("2610", 100000), balance("1200", 999999), balance("2410", 77777), balance("2620", 25050)];
    expect(cashBalance(balances)).toBe(BigInt(125050));
  });

  it("returns zero for empty or no cash accounts", () => {
    expect(cashBalance([])).toBe(BigInt(0));
    expect(cashBalance([balance("1200", 5000)])).toBe(BigInt(0));
  });

  it("handles negative balances", () => {
    const balances = [balance("2610", -30000), balance("2620", 10000)];
    expect(cashBalance(balances)).toBe(BigInt(-20000));
  });
});
