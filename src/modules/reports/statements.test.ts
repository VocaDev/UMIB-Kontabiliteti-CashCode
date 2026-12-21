// The five annual statements (#238), from the rows the annual pack prints too: the same fixture is laid out as a
// PDF in services/ai/tests/test_exports.py, so the screen and the PDF end on the same totals.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import pack from "../../../services/ai/tests/fixtures/annual-pack.json";
import { fromCents, toCents } from "../../lib/money";
import { balanceSheet, profitAndLoss, type AccountBalance } from "../ledger/figures";
import { getClosedYear, getStatement, STATEMENTS, toStatement, type Pair, type StatementKind } from "./statements";

type PackRow = Record<string, string | null>;
/** The rows as PostgREST gives them: the pack's names, in the functions' own column names. */
const rows = (kind: StatementKind): PackRow[] => (pack.data[kind] as PackRow[]).map(({ name, amount, prior, ...row }) => {
  if (kind === "notes") return { ...row, name_sq: name, name_en: null, prior_closing: prior };
  return { ...row, ...(kind === "equity" && { line: row.kind }), name_sq: name, name_en: null, amount, prior_amount: prior };
});
const statement = <K extends StatementKind>(kind: K) => toStatement(kind, rows(kind)) as Extract<ReturnType<typeof toStatement>, { kind: K }>;
const both = ({ amount, prior }: Pair) => [fromCents(amount), fromCents(prior)];

describe("the five statements", () => {
  it("end on the totals of the annual pack, this year and last year", () => {
    const { expected } = pack;
    const balance = statement("balance");
    expect([balance.assets, balance.liabilities, balance.totalEquity, balance.total].map(both))
      .toEqual([expected.total_assets, expected.total_liabilities, expected.total_equity, expected.total_assets]);
    const income = statement("income");
    expect([income.revenue, income.expenses, income.result].map(both)).toEqual([expected.total_revenue, expected.total_expenses, expected.profit]);
    const cash = statement("cash");
    expect([cash.operating, cash.investing, cash.financing, cash.closing].map(both))
      .toEqual([expected.operating, expected.investing, expected.financing, expected.money]);
    const equity = statement("equity");
    expect([equity.result, equity.closing].map(both)).toEqual([expected.profit, expected.total_equity]);
  });

  it("agree with each other: the cash flow and the changes in equity end on the balance sheet", () => {
    for (const year of ["amount", "prior"] as const) {
      const [balance, cash, equity] = [statement("balance"), statement("cash"), statement("equity")];
      expect(cash.opening[year] + cash.operating[year] + cash.investing[year] + cash.financing[year]).toBe(cash.closing[year]);
      const money = balance.assets.lines.filter(({ code }) => code.startsWith("26")).reduce((sum, line) => sum + line[year], BigInt(0));
      expect(cash.closing[year]).toBe(money);
      expect(equity.opening[year] + equity.result[year] + equity.newCapital[year] + equity.withdrawals[year]).toBe(equity.closing[year]);
      expect(equity.closing[year]).toBe(balance.totalEquity[year]);
      expect(balance.assets[year]).toBe(balance.total[year]);
    }
  });

  it("equal Raportet's figures to the cent, from the same balances", () => {
    // The year's accounts as Raportet reads them (figures.ts), with every movement of the year in one month.
    const types = { asset: 1, expense: 1, liability: -1, equity: -1, revenue: -1 } as const;
    const zero = BigInt(0);
    const accounts: AccountBalance[] = [...rows("balance"), ...rows("income")].filter((row) => row.code).map((row) => {
      const type = row.kind as keyof typeof types;
      const net = toCents(row.amount!) * BigInt(types[type]);
      return { code: row.code!, nameSq: row.name_sq!, nameEn: row.name_sq!, type, opening: zero, closing: net,
        debit: net > zero ? net : zero, credit: net < zero ? -net : zero };
    });
    const [sheet, pl] = [balanceSheet(accounts), profitAndLoss(accounts)];
    const [balance, income] = [statement("balance"), statement("income")];
    expect([balance.assets.amount, balance.liabilities.amount, balance.result.amount, balance.totalEquity.amount])
      .toEqual([sheet.assets.total, sheet.liabilities.total, sheet.currentProfit, sheet.netWorth]);
    expect([income.revenue.amount, income.expenses.amount, income.result.amount]).toEqual([pl.revenue.total, pl.expenses.total, pl.profit]);
    for (const [ours, theirs] of [[balance.assets, sheet.assets], [income.expenses, pl.expenses]] as const) {
      const shown = ours.lines.filter((line) => line.amount !== zero).map((line) => [line.code, line.amount]);
      expect(shown).toEqual(theirs.lines.map((line) => [line.accountCode, line.amount]));
    }
  });

  it("keeps the policies and the three tables of the notes", () => {
    const { policies, tables } = statement("notes");
    expect(policies).toEqual(["basis", "currency", "revenue", "fixed_assets", "inventory", "receivables", "vat"]);
    expect(tables.map(({ section, lines, total }) => [section, lines.length, fromCents(total.prior), fromCents(total.movement), fromCents(total.closing)]))
      .toEqual([["fixed_assets", 2, "4900.00", "-1200.00", "3700.00"], ["receivables", 1, "1500.00", "980.00", "2480.00"],
        ["payables", 1, "900.00", "612.35", "1512.35"]]);
  });

  it("refuses an answer it can't trust instead of showing an empty statement", () => {
    expect(() => toStatement("balance", null)).toThrow();
    expect(() => toStatement("income", [])).toThrow(); // no result row
    const [first, ...rest] = rows("balance");
    expect(() => toStatement("balance", [{ ...first, amount: 6000 }, ...rest])).toThrow(); // a float
    expect(() => toStatement("notes", [{ section: "policy", key: "notes.policy.unknown" }])).toThrow();
  });
});

describe("reading them", () => {
  function context(answer: (url: URL, body: unknown) => unknown) {
    const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (input, init) =>
      Response.json(answer(new URL(String(input)), init?.body ? JSON.parse(String(init.body)) : null)) } });
    return { db, company: { id: "company-a" } } as never;
  }

  it("asks for the company and the year, with every amount as text", async () => {
    const asked: string[] = [];
    for (const kind of STATEMENTS) {
      const result = await getStatement(context((url, body) => {
        asked.push(url.pathname.split("/").at(-1)!);
        expect(body).toEqual({ p_company_id: "company-a", p_year: 2026 });
        for (const column of url.searchParams.get("select")!.split(",")) {
          if (/amount|opening|movement|closing/.test(column)) expect(column).toContain("::text");
        }
        return rows(kind);
      }), 2026, kind);
      expect(result.kind).toBe(kind);
    }
    expect(asked).toEqual(["year_balance_sheet", "year_income_statement", "year_cash_flow", "year_equity_changes", "year_notes"]);
  });

  it("says when a year was closed, and nothing for an open one", async () => {
    const closed = { closed_at: "2027-01-12T10:00:00+00:00", result: "-12.50", closing_entry_id: "e1" };
    expect(await getClosedYear(context((url) => {
      expect([url.searchParams.get("company_id"), url.searchParams.get("year")]).toEqual(["eq.company-a", "eq.2026"]);
      return [closed];
    }), 2026)).toEqual({ closedAt: closed.closed_at, result: BigInt(-1250), entryId: "e1" });
    expect(await getClosedYear(context(() => []), 2026)).toBeNull();
  });
});
