import { expect, it } from "vitest";
import { toCents } from "../../lib/money";
import { balanceSheet, profitAndLoss, type AccountBalance } from "./figures";

function account(type: AccountBalance["type"], debit: string, credit: string, opening = "0.00"): AccountBalance {
  const b = { opening: toCents(opening), debit: toCents(debit), credit: toCents(credit) };
  return { type, code: type, nameSq: type, nameEn: type, ...b, closing: b.opening + b.debit - b.credit };
}

it("uses period movements for profit and closing balances for the balance sheet", () => {
  const balances = [
    account("revenue", "0.00", "2000.00", "-300.00"),
    account("expense", "800.00", "0.00"),
    account("asset", "2360.00", "0.00"),
    account("asset", "144.00", "0.00"),
    account("liability", "0.00", "1304.00"),
    account("equity", "300.00", "0.00"),
  ];
  const pl = profitAndLoss(balances);
  const sheet = balanceSheet(balances);
  expect(pl.profit).toBe(BigInt(120000));
  expect(sheet.assets.total).toBe(BigInt(250400));
  expect(sheet.liabilities.total).toBe(BigInt(130400));
  expect(sheet.netWorth).toBe(BigInt(120000));
});

it("keeps reversals and cents above the JavaScript safe integer limit exact", () => {
  const pl = profitAndLoss([
    account("revenue", "0.00", "90071992547409.99"),
    account("expense", "90071992547409.98", "0.00"),
  ]);
  expect(pl.profit).toBe(BigInt(1));
  expect(profitAndLoss([account("revenue", "0.01", "0.00")]).profit).toBe(BigInt(-1));
});
