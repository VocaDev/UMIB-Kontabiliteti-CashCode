import { sumCents } from "../../lib/money";

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type Account = { code: string; nameSq: string; nameEn: string; type: AccountType };
export type AccountBalance = Account & { opening: bigint; debit: bigint; credit: bigint; closing: bigint };
export type AmountLine = { accountCode: string; nameSq: string; nameEn: string; amount: bigint };
export type AmountGroup = { total: bigint; lines: AmountLine[] };
export type ProfitAndLoss = { revenue: AmountGroup; expenses: AmountGroup; profit: bigint };
export type BalanceSheet = { assets: AmountGroup; liabilities: AmountGroup; equity: AmountGroup; currentProfit: bigint; netWorth: bigint };

function group(balances: AccountBalance[], type: AccountType, amountOf: (b: AccountBalance) => bigint): AmountGroup {
  const lines = balances
    .filter((b) => b.type === type)
    .map((b) => ({ accountCode: b.code, nameSq: b.nameSq, nameEn: b.nameEn, amount: amountOf(b) }))
    .filter((line) => line.amount !== BigInt(0));
  return { total: sumCents(lines.map((line) => line.amount)), lines };
}

export function profitAndLoss(balances: AccountBalance[]): ProfitAndLoss {
  const revenue = group(balances, "revenue", (b) => b.credit - b.debit);
  const expenses = group(balances, "expense", (b) => b.debit - b.credit);
  return { revenue, expenses, profit: revenue.total - expenses.total };
}

export function balanceSheet(balances: AccountBalance[]): BalanceSheet {
  const equity = group(balances, "equity", (b) => -b.closing);
  const currentProfit = -sumCents(balances.filter((b) => b.type === "revenue" || b.type === "expense").map((b) => b.closing));
  return {
    assets: group(balances, "asset", (b) => b.closing),
    liabilities: group(balances, "liability", (b) => -b.closing),
    equity,
    currentProfit,
    netWorth: equity.total + currentProfit,
  };
}
