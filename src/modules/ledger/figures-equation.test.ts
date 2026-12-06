import { describe, expect, it } from "vitest";
import { toCents } from "../../lib/money";
import { balanceSheet, profitAndLoss, type AccountBalance } from "./figures";

function account(type: AccountBalance["type"], code: string, opening: string, debit: string, credit: string): AccountBalance {
  const b = { opening: toCents(opening), debit: toCents(debit), credit: toCents(credit) };
  return { type, code, nameSq: code, nameEn: code, ...b, closing: b.opening + b.debit - b.credit };
}

// A small company, in euros. Opening: 5 000.00 bank + 500.00 cash against 5 500.00 equity.
// October: a sale of 1 000.00 + 180.00 VAT paid into the bank, and a 300.00 expense paid from the bank.
const october = [
  account("asset", "2610", "5000.00", "1180.00", "300.00"),
  account("asset", "2650", "500.00", "0.00", "0.00"),
  account("asset", "1200", "0.00", "0.00", "0.00"),
  account("liability", "4710", "0.00", "0.00", "180.00"),
  account("equity", "3000", "-5500.00", "0.00", "0.00"),
  account("revenue", "7010", "0.00", "0.00", "1000.00"),
  account("expense", "6010", "0.00", "300.00", "0.00"),
];

describe("profitAndLoss", () => {
  it("returns correct totals and lines for revenue and expenses", () => {
    const pl = profitAndLoss(october);
    expect(pl.revenue.total).toBe(BigInt(100000));
    expect(pl.expenses.total).toBe(BigInt(30000));
    expect(pl.profit).toBe(BigInt(70000));
    expect(pl.revenue.lines.map(l => [l.accountCode, l.amount])).toEqual([
      ["7010", BigInt(100000)],
    ]);
    expect(pl.expenses.lines.map(l => [l.accountCode, l.amount])).toEqual([
      ["6010", BigInt(30000)],
    ]);
  });

  it("lower revenue when a credit note reduces the revenue", () => {
    const pl = profitAndLoss([
      ...october,
      account("revenue", "7020", "0.00", "200.00", "0.00"),
    ]);
    expect(pl.revenue.total).toBe(BigInt(80000));
    expect(pl.profit).toBe(BigInt(50000));
  });

  it("negative profit for a loss", () => {
    const pl = profitAndLoss([
      account("revenue", "7010", "0.00", "0.00", "100.00"),
      account("expense", "6010", "0.00", "250.50", "0.00"),
    ]);
    expect(pl.profit).toBe(BigInt(-15050));
  });

  it("empty and unrelated entries give zero profit and no lines", () => {
    const plEmpty = profitAndLoss([]);
    expect(plEmpty.profit).toBe(BigInt(0));
    expect(plEmpty.revenue.lines).toEqual([]);
    expect(plEmpty.expenses.lines).toEqual([]);

    const plUnrelated = profitAndLoss([
      account("asset", "2610", "0.00", "50.00", "0.00"),
    ]);
    expect(plUnrelated.profit).toBe(BigInt(0));
  });
});

describe("balanceSheet", () => {
  it("produces correct totals, current profit and net worth", () => {
    const sheet = balanceSheet(october);
    expect(sheet.assets.total).toBe(BigInt(638000));
    expect(sheet.liabilities.total).toBe(BigInt(18000));
    expect(sheet.equity.total).toBe(BigInt(550000));
    expect(sheet.currentProfit).toBe(BigInt(70000));
    expect(sheet.netWorth).toBe(BigInt(620000));
  });

  it("omits zero balance accounts from the lines", () => {
    const sheet = balanceSheet(october);
    expect(sheet.assets.lines.map(l => [l.accountCode, l.amount])).toEqual([
      ["2610", BigInt(588000)],
      ["2650", BigInt(50000)],
    ]);
    expect(sheet.liabilities.lines.map(l => l.accountCode)).toEqual(["4710"]);
  });

  it("holds the accounting equation", () => {
    const sheet = balanceSheet(october);
    expect(sheet.assets.total).toBe(sheet.liabilities.total + sheet.equity.total + sheet.currentProfit);
    expect(sheet.assets.total - sheet.liabilities.total).toBe(sheet.netWorth);
  });

  it("equation holds with a loss month", () => {
    const balances = [
      account("asset", "2610", "1000.00", "0.00", "400.00"),
      account("equity", "3000", "-1000.00", "0.00", "0.00"),
      account("expense", "6010", "0.00", "400.00", "0.00"),
    ];
    const sheet = balanceSheet(balances);
    expect(sheet.currentProfit).toBe(BigInt(-40000));
    expect(sheet.assets.total).toBe(sheet.liabilities.total + sheet.equity.total + sheet.currentProfit);
  });

  it("handles an empty list", () => {
    const sheet = balanceSheet([]);
    expect(sheet.assets.total).toBe(BigInt(0));
    expect(sheet.netWorth).toBe(BigInt(0));
    expect(sheet.assets.lines).toEqual([]);
  });

  it("trial balance of october is balanced", () => {
    const sumClosing = october.reduce((total, b) => total + b.closing, BigInt(0));
    expect(sumClosing).toBe(BigInt(0));
  });
});
