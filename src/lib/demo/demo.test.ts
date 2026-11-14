import { describe, expect, it } from "vitest";
import { sumCents, toCents } from "../money";
import { isValidEntry } from "./books";
import {
  DEMO_COMPANY_ID,
  getAccountBalances,
  getAccounts,
  getBalanceSheet,
  getInvoices,
  getJournalEntries,
  getProfitAndLoss,
  type JournalEntry,
} from "./index";
import { parseCsv, seed } from "./seed";

const OCT = { year: 2026, month: 10 };
const NOV = { year: 2026, month: 11 };
const SEP = { year: 2026, month: 9 };
const COMPANIES = ["COMP_01", "COMP_02"];
const cents = (n: number) => BigInt(n);

describe("parseCsv", () => {
  it("reads quoted commas, doubled quotes, CRLF and empty last fields", () => {
    expect(parseCsv('code,name,note\r\n1,"Banka, ProCredit",\r\n2,"say ""hi""",x')).toEqual([
      { code: "1", name: "Banka, ProCredit", note: "" },
      { code: "2", name: 'say "hi"', note: "x" },
    ]);
  });

  it("rejects a row with the wrong number of fields", () => {
    expect(() => parseCsv("a,b\n1,2,3\n")).toThrow(/row 2/);
  });
});

describe("journal entries", () => {
  it("keeps every seed entry, and every one balances", async () => {
    const all: JournalEntry[] = [];
    for (const id of COMPANIES) all.push(...(await getJournalEntries(id, OCT)));
    expect(all).toHaveLength(seed().entries.length);
    for (const entry of all) {
      expect(entry.lines.length).toBeGreaterThanOrEqual(2);
      expect(sumCents(entry.lines.map((l) => l.debit))).toBe(sumCents(entry.lines.map((l) => l.credit)));
    }
  });

  it("leaves out entries that break the double-entry rules", () => {
    const codes = new Set(["2610", "7010"]);
    const line = (accountCode: string, debit: string, credit: string) => ({
      lineNo: 1,
      accountCode,
      description: "",
      debit: toCents(debit),
      credit: toCents(credit),
    });
    const entry = (...lines: ReturnType<typeof line>[]): JournalEntry => ({
      id: "X",
      companyId: "C",
      entryNo: "X",
      entryDate: "2026-10-01",
      description: "",
      lines,
    });
    expect(isValidEntry(entry(line("2610", "10.00", "0"), line("7010", "0", "10.00")), codes)).toBe(true);
    expect(isValidEntry(entry(line("2610", "10.00", "0"), line("7010", "0", "9.99")), codes)).toBe(false);
    expect(isValidEntry(entry(line("2610", "0", "0"), line("7010", "0", "0")), codes)).toBe(false);
    expect(isValidEntry(entry(line("2610", "10.00", "10.00"), line("7010", "0", "0")), codes)).toBe(false);
    expect(isValidEntry(entry(line("2610", "10.00", "0"), line("9999", "0", "10.00")), codes)).toBe(false);
    expect(isValidEntry(entry(line("2610", "10.00", "0")), codes)).toBe(false);
  });

  it("filters by month and gives an unknown company nothing", async () => {
    expect(await getJournalEntries(DEMO_COMPANY_ID, SEP)).toEqual([]);
    expect(await getJournalEntries("UNKNOWN", OCT)).toEqual([]);
    expect(await getAccounts("UNKNOWN")).toEqual([]);
    expect(await getAccounts(DEMO_COMPANY_ID)).toHaveLength(45);
  });
});

describe("balances and reports", () => {
  it("keeps total debit equal to total credit in the trial balance", async () => {
    for (const id of COMPANIES) {
      const rows = await getAccountBalances(id, OCT);
      expect(sumCents(rows.map((r) => r.debit))).toBe(sumCents(rows.map((r) => r.credit)));
      expect(sumCents(rows.map((r) => r.closing))).toBe(cents(0));
    }
  });

  it("works out the profit and loss in cents, and the lines add up to the totals", async () => {
    const pl = await getProfitAndLoss(DEMO_COMPANY_ID, OCT);
    expect(typeof pl.profit).toBe("bigint");
    expect(pl.revenue.total).toBe(cents(200000)); // 2 000,00 €
    expect(pl.expenses.total).toBe(cents(80000)); // 800,00 €
    expect(pl.profit).toBe(cents(120000));
    expect(sumCents(pl.revenue.lines.map((l) => l.amount))).toBe(pl.revenue.total);
    expect(sumCents(pl.expenses.lines.map((l) => l.amount))).toBe(pl.expenses.total);

    const other = await getProfitAndLoss("COMP_01", OCT);
    expect([other.revenue.total, other.expenses.total, other.profit]).toEqual([cents(100000), cents(51500), cents(48500)]);
  });

  it("balances: what you have = what you owe + equity + profit", async () => {
    for (const id of COMPANIES) {
      const b = await getBalanceSheet(id, OCT);
      expect(b.assets.total).toBe(b.liabilities.total + b.equity.total + b.currentProfit);
      expect(b.currentProfit).toBe((await getProfitAndLoss(id, OCT)).profit);
    }
    const b = await getBalanceSheet(DEMO_COMPANY_ID, OCT);
    expect(b.assets.total).toBe(cents(250400)); // bank 2 360,00 + deductible VAT 144,00
    expect(b.liabilities.total).toBe(cents(130400)); // supplier 944,00 + VAT payable 360,00
  });

  it("starts November with October's closing balances", async () => {
    const oct = await getAccountBalances(DEMO_COMPANY_ID, OCT);
    const nov = await getAccountBalances(DEMO_COMPANY_ID, NOV);
    expect(nov.map((r) => [r.code, r.opening])).toEqual(oct.map((r) => [r.code, r.closing]));
    expect((await getProfitAndLoss(DEMO_COMPANY_ID, NOV)).profit).toBe(cents(0));
  });
});

describe("invoices and open amounts", () => {
  it("has seed invoices whose total is net + VAT", () => {
    for (const i of seed().invoices) expect(i.grossTotal).toBe(i.netTotal + i.vatTotal);
  });

  it("subtracts the matched bank payments", async () => {
    const invoices = await getInvoices(DEMO_COMPANY_ID, OCT);
    const open = Object.fromEntries(invoices.map((i) => [i.id, [i.amountPaid, i.amountOpen]]));
    expect(open).toEqual({
      "INV-2026-003": [cents(236000), cents(0)], // paid in full by BNK-004
      "INV-2026-004": [cents(0), cents(94400)], // no bank line yet
    });
    expect(await getInvoices(DEMO_COMPANY_ID, OCT, "purchase")).toHaveLength(1);
    for (const i of await getInvoices("COMP_01", OCT)) expect(i.amountOpen).toBe(cents(0)); // both paid
  });
});
