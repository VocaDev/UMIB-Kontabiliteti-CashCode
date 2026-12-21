// December after close_year (#229): the closing entry is in account_balances, but it isn't December's activity.
// A year of 120 000.00 revenue and 48 000.00 expenses, of which 10 000.00 and 4 000.00 in December.
import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { balanceSheet, profitAndLoss } from "./figures";
import { getOwnerTrend } from "./owner-queries";
import { getChart } from "./queries";

const cents = (euros: number) => BigInt(euros * 100);
const november = { id: "nov", year: 2026, month: 11, status: "sealed" } as const;
const december = { id: "dec", year: 2026, month: 12, status: "sealed" } as const;
const types = { bank: "asset", retained: "equity", sales: "revenue", rent: "expense" } as const;
type Code = keyof typeof types;
const balance = (period_id: string, account_id: Code, debit: string, credit: string) =>
  ({ period_id, account_id, debit, credit, accounts: { type: types[account_id] } });
const tables: Record<string, object[]> = {
  accounts: Object.entries(types).map(([id, type]) => ({ id, code: id, name_sq: id, name_en: null, type })),
  account_balances: [
    balance("nov", "bank", "110000.00", "44000.00"), balance("nov", "sales", "0.00", "110000.00"), balance("nov", "rent", "44000.00", "0.00"),
    balance("dec", "bank", "10000.00", "4000.00"), balance("dec", "sales", "120000.00", "10000.00"),
    balance("dec", "rent", "4000.00", "48000.00"), balance("dec", "retained", "0.00", "72000.00"),
  ],
  journal_lines: [
    { account_id: "sales", debit: "120000.00", credit: "0.00" }, { account_id: "rent", debit: "0.00", credit: "48000.00" },
    { account_id: "retained", debit: "0.00", credit: "72000.00" },
  ].map((line) => ({ ...line, accounts: { type: types[line.account_id as Code] }, journal_entries: { period_id: "dec" } })),
};

function context(period: typeof november | typeof december) {
  const requests: URL[] = [];
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(url);
    const table = url.pathname.split("/").at(-1)!;
    const revenueOnly = url.searchParams.has("accounts.type");
    return Response.json(tables[table].filter((row) => !revenueOnly
      || ["revenue", "expense"].includes((row as { accounts: { type: string } }).accounts.type)));
  } } });
  const read = { db, company: { id: "company" }, role: "owner", period, periods: [november, december] } as unknown as PeriodContext;
  return { read, closingReads: () => requests.filter((url) => url.pathname.endsWith("journal_lines")) };
}

it("leaves the closing entry out of December's income statement and keeps it in the balances", async () => {
  const { read, closingReads } = context(december);
  const { balances } = await getChart(read);
  const pl = profitAndLoss(balances);
  expect([pl.revenue.total, pl.expenses.total, pl.profit]).toEqual([cents(10_000), cents(4_000), cents(6_000)]);

  const sheet = balanceSheet(balances);
  expect([sheet.assets.total, sheet.equity.total, sheet.currentProfit, sheet.netWorth]).toEqual(
    [cents(72_000), cents(72_000), cents(0), cents(72_000)]);
  // The trial balance is the whole month, with the closing entry.
  expect(balances.find(({ id }) => id === "sales")).toMatchObject(
    { opening: cents(-110_000), debit: cents(120_000), credit: cents(10_000), closing: cents(0) });

  const [url, ...more] = closingReads();
  expect(more).toEqual([]);
  expect(url.searchParams.get("company_id")).toBe("eq.company");
  expect(url.searchParams.get("journal_entries.source")).toBe("eq.closing");
  expect(url.searchParams.get("journal_entries.period_id")).toBe("in.(dec)");
});

it("shows December's own activity in the CEO's trend", async () => {
  const trend = await getOwnerTrend(context(december).read);
  expect(trend.map(({ income, expenses, profit }) => [income, expenses, profit])).toEqual([
    [cents(110_000), cents(44_000), cents(66_000)], [cents(10_000), cents(4_000), cents(6_000)]]);
});

it("reads no lines for a month that can't have a closing entry", async () => {
  const { read, closingReads } = context(november);
  await getChart(read);
  await getOwnerTrend(read);
  expect(closingReads()).toEqual([]);
});
