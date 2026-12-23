// The totals of the cards are the balances of the ledger accounts (#219). The case of the full test of 19 Dec:
// receivables 421.52 in the reports and 21.52 in the list; payables 1,388.00 against 800.00.
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import type { Chart } from "../ledger/queries";
import type { PeriodContext } from "../periods/queries";
import { getOpenAmounts, getUninvoiced } from "./cards-queries";

const c = BigInt;
const getChart = vi.hoisted(() => vi.fn());
const getVatDue = vi.hoisted(() => vi.fn());
vi.mock("../bank/queries", () => ({ getBookCash: async () => BigInt(500000) }));
vi.mock("../invoices/payment", () => ({ todayInKosovo: () => "2026-12-21" }));
vi.mock("../invoices/queries", () => ({ getVatDue }));
vi.mock("../ledger/queries", () => ({
  getChart, getPostingAccounts: async () => new Map([["receivables", "2410"], ["payables", "4010"], ["vat_output", "4720"], ["vat_input", "4710"]]),
}));

const account = (code: string, type: string, closing: number) =>
  ({ id: code, code, type, nameSq: `sq ${code}`, nameEn: `en ${code}`, opening: c(0), debit: c(0), credit: c(0), closing: c(closing) });
const chart = {
  hasMovements: true,
  balances: [
    account("2410", "asset", 42152), account("2440", "asset", 9900), account("4010", "liability", -80000), account("4110", "liability", -47600),
    account("4210", "liability", -3200), account("4310", "liability", -8000), account("4510", "liability", -5000),
    account("4710", "asset", 2000), account("4720", "liability", -7000),
  ],
} as unknown as Chart;
const period = (month: number) => ({ id: `p${month}`, year: 2026, month, status: "open" as const });
const company = { id: "company", name: "Furra", nui: null, color: null, vat_registered: true };

const tables: Record<string, unknown[]> = {
  invoice_open_amounts: [
    { invoice_id: "s1", partner_id: "hotel", kind: "sales", number: "SH-1", due_date: "2026-12-01", amount_open: "21.52" },
    { invoice_id: "b1", partner_id: "keds", kind: "purchase", number: "F-9", due_date: null, amount_open: "693.80" },
  ],
  open_partner_balances: [
    { side: "receivable", account_id: "2410", partner_id: "hotel", opening: "0.00", balance: "21.52", invoiced: "21.52" },
    { side: "receivable", account_id: "2410", partner_id: null, opening: "400.00", balance: "400.00", invoiced: "0.00" },
    { side: "payable", account_id: "4010", partner_id: "keds", opening: "0.00", balance: "693.80", invoiced: "693.80" },
    { side: "payable", account_id: "4010", partner_id: "drini", opening: "0.00", balance: "106.20", invoiced: "0.00" },
  ],
  partners: [{ id: "hotel", name: "Hotel Bjeshka" }, { id: "keds", name: "KEDS" }, { id: "drini", name: "Mulliri Drini" }],
  payroll_runs: [
    { entry_id: "e-new", net_total: "476.00", wage_tax_total: "32.00", employee_pension_total: "40.00", employer_pension_total: "40.00", periods: { year: 2026, month: 11 } },
    { entry_id: "e-old", net_total: "999.00", wage_tax_total: "99.00", employee_pension_total: "9.00", employer_pension_total: "9.00", periods: { year: 2026, month: 11 } },
  ],
  journal_entries: [{ reversal_of: "e-old" }],
};
const seen: { table: string; params: URLSearchParams; body: string | null }[] = [];
const db = createClient("https://test.kontix.invalid", "test-key", {
  global: { fetch: async (url, init) => {
    const u = new URL(String(url));
    const table = u.pathname.split("/").pop()!;
    seen.push({ table, params: u.searchParams, body: typeof init?.body === "string" ? init.body : null });
    return Response.json(tables[table]);
  } },
});
const context = (month = 12): PeriodContext => ({
  status: "ready", db, company, role: "admin", period: period(month), periods: [period(10), period(11), period(12)], memberships: [],
});

beforeEach(() => {
  seen.length = 0;
  getChart.mockReset().mockResolvedValue(chart);
  getVatDue.mockReset().mockImplementation(async ({ period: { month } }: PeriodContext) => ({
    amount: month === 11 ? c(5000) : c(0), dueDate: `2026-${month + 1}-20`,
  }));
});

it("adds up to the accounts: 421.52 owed to us and 1,388.00 plus VAT that we owe", async () => {
  const open = await getOpenAmounts(context(), chart, "sq");
  expect(open.receivableTotal).toBe(c(42152));
  expect(open.receivables.map((row) => [row.kind, row.name, row.amount])).toEqual([["invoice", "Hotel Bjeshka", c(2152)], ["opening", null, c(40000)]]);
  expect(open.payableAccounts.map((row) => [row.accountCode, row.amount])).toEqual([["4010", c(80000)], ["4110", c(47600)], ["4210", c(3200)], ["4310", c(8000)]]);
  expect(open.payableTotal).toBe(c(138800 + 5000));
  expect(open.payables.map((row) => [row.kind, row.name, row.amount, row.dueDate])).toEqual([
    ["invoice", "KEDS", c(69380), null], ["balance", "Mulliri Drini", c(10620), null],
    ["wages", null, c(47600), "2026-11-30"], ["wage_tax", null, c(3200), "2026-12-15"], ["pension", null, c(8000), "2026-12-15"],
    ["vat", null, c(5000), "2026-12-20"],
  ]);
  expect([open.vatToPay, open.cash, open.monthEnd.payables]).toEqual([c(5000), c(500000), c(138800)]);
  // The chosen month is the last one, so its chart is today's.
  expect(getChart).not.toHaveBeenCalled();
});

it("reads only the open company, and keeps today's amounts when an earlier month is chosen", async () => {
  const october = { ...chart, balances: chart.balances.map((row) => ({ ...row, closing: row.code === "2410" ? c(100) : c(0) })) };
  const open = await getOpenAmounts(context(10), october, "sq");
  expect(getChart).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ period: period(12) }));
  expect(open.receivableTotal).toBe(c(42152));
  expect(open.monthEnd).toEqual({ receivables: c(100), payables: c(0) });
  for (const { table, params, body } of seen) {
    if (table === "open_partner_balances") expect(JSON.parse(body!)).toEqual({ p_company_id: "company" });
    else expect(params.get("company_id")).toBe("eq.company");
  }
});

it("names an account nobody can be named for, and asks for no VAT of a company that isn't registered", async () => {
  const loan = { ...chart, balances: [...chart.balances.filter(({ code }) => !code.startsWith("47")), account("4610", "liability", -100000)] } as unknown as Chart;
  const open = await getOpenAmounts({ ...context(), company: { ...company, vat_registered: false } }, loan, "en");
  expect(open.payables.at(-1)).toMatchObject({ kind: "account", name: "en 4610", amount: c(100000), settles: false });
  expect(open.payableTotal).toBe(c(238800));
  expect(getVatDue).not.toHaveBeenCalled();
});

it("gives the CEO's Faturat what is owed with no invoice: the approved bill of 106.20", async () => {
  expect((await getUninvoiced(context(), "payable")).map((row) => [row.kind, row.name, row.amount])).toEqual([["balance", "Mulliri Drini", c(10620)]]);
  expect((await getUninvoiced(context(), "receivable")).map((row) => [row.kind, row.amount])).toEqual([["opening", c(40000)]]);
});

it("names the tax held back from rent by its month, due on the 15th of the next one (#392)", async () => {
  tables.rent_tax_rows = [
    { entry_id: "r1", period_id: "p11", entry_no: "1", entry_date: "2026-11-03", description: "Qiraja", partner_name: null, state: "withheld", base: "300.00", tax: "27.00", mode: "owed" },
    { entry_id: "r2", period_id: "p11", entry_no: "2", entry_date: "2026-11-04", description: "Qiraja", partner_name: null, state: "open", base: "100.00", tax: "9.00", mode: "owed" },
  ];
  const withRent = { ...chart, balances: [...chart.balances, account("4220", "liability", -2700)] } as Chart;
  getChart.mockResolvedValue(withRent);
  const open = await getOpenAmounts(context(), withRent, "sq");
  expect(open.payables.filter((row) => row.kind === "rent_tax").map((row) => [row.month?.month, row.amount, row.dueDate, row.settles]))
    .toEqual([[11, c(2700), "2026-12-15", true]]);
  expect(seen.some(({ table }) => table === "rent_tax_rows")).toBe(true);
});

it("doesn't read the rent when no tax is owed for it", async () => {
  await getOpenAmounts(context(), chart, "sq");
  expect(seen.some(({ table }) => table === "rent_tax_rows")).toBe(false);
});

it("names the tax of a declared quarter, due on the 15th after it (#392)", async () => {
  tables.standing_quarter_returns = [{ year: 2026, quarter: 3, legal_form: "individual", received: "700.00", trade: "500.00", services: "200.00", rent: "0.00", tax: "37.50", pension: "150.00", entry_id: "q" }];
  const withTax = { ...chart, balances: [...chart.balances, account("4410", "liability", -18750)] } as Chart;
  getChart.mockResolvedValue(withTax);
  const open = await getOpenAmounts(context(), withTax, "sq");
  expect(open.payables.filter((row) => row.kind === "income_tax").map((row) => [row.month?.month, row.amount, row.dueDate, row.settles]))
    .toEqual([[9, c(18750), "2026-10-15", true]]);
});
