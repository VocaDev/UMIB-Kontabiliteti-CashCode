import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sumCents, toCents } from "../money";
import { accountBalances, hasValidVatRate, hashChain, isValidEntry, openByPartner, openTotals, percentOf, suppliersWithoutNui, vatDue, withOpenAmounts } from "./books";
import {
  DEMO_COMPANY_ID,
  getAccountBalances,
  getAccounts,
  getAiActions,
  getBalanceSheet,
  getBankSummary,
  getCashBalance,
  getDocuments,
  getExpensesByCategory,
  getHashChain,
  getInvoices,
  getJournalEntries,
  getMonthClose,
  getVatRates,
  getOwnerQuestions,
  getPartnerLedger,
  getPayables,
  getProfitAndLoss,
  getReceivables,
  getReceivablesTotals,
  getVatDue,
  type InvoiceRow,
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
    expect(pl.revenue.total).toBe(cents(430000)); // 2 000,00 seed + 2 300,00 demo-only
    expect(pl.expenses.total).toBe(cents(138000)); // 800,00 seed + 580,00 demo-only
    expect(pl.profit).toBe(cents(292000));
    expect(sumCents(pl.revenue.lines.map((l) => l.amount))).toBe(pl.revenue.total);
    expect(sumCents(pl.expenses.lines.map((l) => l.amount))).toBe(pl.expenses.total);

    const other = await getProfitAndLoss("COMP_01", OCT);
    expect([other.revenue.total, other.expenses.total, other.profit]).toEqual([cents(100000), cents(51500), cents(48500)]);
  });

  it("balances: what you have = what you owe + equity + profit", async () => {
    for (const id of COMPANIES) {
      const b = await getBalanceSheet(id, OCT);
      expect(b.assets.total).toBe(b.liabilities.total + b.equity.total + b.currentProfit);
      expect(b.assets.total - b.liabilities.total).toBe(b.netWorth);
      expect(b.currentProfit).toBe((await getProfitAndLoss(id, OCT)).profit);
    }
    const b = await getBalanceSheet(DEMO_COMPANY_ID, OCT);
    expect(b.assets.total).toBe(cents(483240)); // bank 1 888,00 + customers 2 714,00 + deductible VAT 230,40
    expect(b.liabilities.total).toBe(cents(191240)); // suppliers 1 138,40 + VAT payable 774,00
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
      "DEMO-INV-1": [cents(47200), cents(0)], // paid by DEMO-BNK-1
      "DEMO-INV-2": [cents(0), cents(94400)],
      "DEMO-INV-3": [cents(0), cents(177000)],
      "DEMO-INV-4": [cents(0), cents(19440)],
    });
    expect(await getInvoices(DEMO_COMPANY_ID, OCT, "purchase")).toHaveLength(3);
    for (const i of await getInvoices("COMP_01", OCT)) expect(i.amountOpen).toBe(cents(0)); // both paid
  });

  it("lists who owes the company and whom it owes, with days overdue at the end of the month", async () => {
    const owed = await getReceivables(DEMO_COMPANY_ID, OCT);
    expect(owed.map((p) => [p.partnerName, p.amountOpen, p.daysOverdue])).toEqual([
      ["Market Fusha SH.P.K.", cents(177000), 0], // due 19.11
      ["Hotel Bjeshka SH.P.K.", cents(94400), 15], // due 16.10
    ]);
    const owe = await getPayables(DEMO_COMPANY_ID, OCT);
    expect(owe.map((p) => [p.partnerName, p.amountOpen])).toEqual([
      ["Vlera Trading", cents(94400)],
      ["Energji Kos SH.A.", cents(19440)],
    ]);
    expect(await getPayables("COMP_01", OCT)).toEqual([]);
    expect(await getReceivablesTotals(DEMO_COMPANY_ID, OCT)).toEqual({ total: cents(271400), late: cents(94400), lateCount: 1, count: 2 });
  });

  it("counts only the invoices past their due date as late, not the late partner's other invoices", () => {
    const partner = { id: "P", companyId: "C", name: "Kafe Ura", kind: "customer" as const, nui: "812015339" };
    const invoice = (id: string, dueDate: string, gross: number): InvoiceRow => ({
      id,
      companyId: "C",
      kind: "sales",
      number: id,
      partnerId: "P",
      issueDate: "2026-10-01",
      dueDate,
      accountCode: "7010",
      netTotal: cents(gross),
      vatTotal: cents(0),
      grossTotal: cents(gross),
    });
    const rows = [invoice("late", "2026-10-16", 10000), invoice("not due yet", "2026-11-19", 25000)];
    const owed = openByPartner(withOpenAmounts(rows, [partner], [], OCT), "sales");
    expect(owed.map((p) => [p.amountOpen, p.daysOverdue])).toEqual([[cents(35000), 15]]); // one partner, late since 16.10
    expect(openTotals(owed)).toEqual({ total: cents(35000), late: cents(10000), lateCount: 1, count: 1 });
  });

  it("puts a partner's invoices, payments and open balance on one page", async () => {
    const transport = await getPartnerLedger(DEMO_COMPANY_ID, "PART_04", OCT);
    expect([transport?.invoiced, transport?.paid, transport?.open]).toEqual([cents(236000), cents(236000), cents(0)]);
    expect(transport?.payments.map((p) => p.id)).toEqual(["BNK-004"]);
    const hotel = await getPartnerLedger(DEMO_COMPANY_ID, "DEMO-PART-4", OCT);
    expect([hotel?.open, hotel?.invoices[0].daysOverdue]).toEqual([cents(94400), 15]);
    expect(await getPartnerLedger(DEMO_COMPANY_ID, "PART_01", OCT)).toBeNull(); // a partner of COMP_01
  });
});

describe("expenses and documents", () => {
  it("splits every expense into one category, and the categories add up to the total", async () => {
    const categories = await getExpensesByCategory(DEMO_COMPANY_ID, OCT);
    expect(categories.map((c) => [c.key, c.total])).toEqual([
      ["rent", cents(40000)],
      ["electricity", cents(18000)],
      ["suppliers", cents(80000)],
      ["salaries", cents(0)],
      ["other", cents(0)],
    ]);
    expect(sumCents(categories.map((c) => c.total))).toBe((await getProfitAndLoss(DEMO_COMPANY_ID, OCT)).expenses.total);
  });

  it("shows what the AI read from each document", async () => {
    const docs = await getDocuments(DEMO_COMPANY_ID);
    expect(docs.map((d) => [d.status, d.readAs?.amount ?? null])).toEqual([
      ["reading", null],
      ["waiting", cents(23600)],
      ["waiting", cents(47200)],
      ["recorded", cents(19440)],
      ["recorded", cents(94400)],
    ]);
  });
});

describe("the hash chain", () => {
  const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

  it("links every entry to the one before, starting from 64 zeros", async () => {
    const chain = await getHashChain(DEMO_COMPANY_ID);
    expect(chain).toHaveLength(8); // 3 seed entries + 5 demo-only
    expect(chain[0].prevHash).toBe("0".repeat(64));
    chain.slice(1).forEach((link, i) => expect(link.prevHash).toBe(chain[i].hash));
    expect(chain[0].text.split("\n")[0]).toMatch(/^v2\|COMP_02\|1\|DEMO-JRN-1\|2026-10-01\|/);
    expect(chain[0].hash).toBe(sha256(chain[0].text));
  });

  it("breaks the changed entry and every one after it when one cent changes", async () => {
    const chain = await getHashChain(DEMO_COMPANY_ID);
    const entries = await getJournalEntries(DEMO_COMPANY_ID, OCT);
    const changed = entries.map((e, i) => (i === 2 ? { ...e, lines: e.lines.map((l, j) => (j === 0 ? { ...l, debit: l.debit + cents(1) } : l)) } : e));
    const after = hashChain(DEMO_COMPANY_ID, changed, sha256);
    expect(after.map((link, i) => link.hash === chain[i].hash)).toEqual([true, true, false, false, false, false, false, false]);
  });
});

describe("the owner's summary", () => {
  it("works out the month's VAT and the money in the bank", async () => {
    // Output VAT 774,00 minus deductible VAT 230,40, due by the 20th of November.
    expect(await getVatDue(DEMO_COMPANY_ID, OCT)).toEqual({ period: OCT, amount: cents(54360), dueDate: "2026-11-20" });
    expect(await getCashBalance(DEMO_COMPANY_ID, OCT)).toBe(cents(188800)); // 2 360,00 in, 472,00 rent out
  });

  it("puts the bank next to the books: books + unexplained lines = bank", async () => {
    const bank = await getBankSummary(DEMO_COMPANY_ID, OCT);
    expect([bank.bankBalance, bank.bookBalance, bank.unexplained]).toEqual([cents(178800), cents(188800), cents(-10000)]);
    expect(bank.bookBalance + bank.unexplained).toBe(bank.bankBalance);
    expect(bank.unmatched.map((l) => l.id)).toEqual(["BNK-005"]); // the 100,00 withdrawal the AI asks about
    const first = await getBankSummary("COMP_01", OCT);
    expect(first.bankBalance).toBe(first.bookBalance); // everything matched
  });

  it("lists what is left before closing the month, and stops the VAT steps on a missing NUI", async () => {
    const close = await getMonthClose(DEMO_COMPANY_ID, OCT);
    expect(close.checklist.map((i) => [i.key, i.done, i.problems])).toEqual([
      ["documents", false, 3], // one being read, two waiting for the owner
      ["questions", false, 3],
      ["bank", false, 1], // the 100,00 withdrawal
      ["vat", false, 1], // October's VAT is not filed
    ]);
    expect(close.checks.map((i) => [i.key, i.done, i.checked])).toEqual([
      ["duplicates", true, 6],
      ["vatRates", true, 6],
      ["nui", false, 0],
    ]);
    expect(close.left).toBe(5);
    expect(close.vat?.step).toBe(1);
    expect(close.vat?.blockedBy).toEqual(["Vlera Trading"]); // its 944,00 invoice carries VAT
  });

  it("keeps the month's VAT unchanged in a month that also pays last month's VAT", () => {
    // November: one sale with 180,00 VAT, one purchase with 90,00 VAT, and October's 543,60 paid to ATK.
    const invoices = [
      { kind: "sales" as const, vatTotal: cents(18000) },
      { kind: "purchase" as const, vatTotal: cents(9000) },
    ];
    const line = (lineNo: number, accountCode: string, debit: number, credit: number) => ({ lineNo, accountCode, description: "", debit: cents(debit), credit: cents(credit) });
    const entry = (id: string, lines: ReturnType<typeof line>[]): JournalEntry => ({ id, companyId: "C", entryNo: id, entryDate: "2026-11-20", description: id, lines });
    const entries = [
      entry("sale", [line(1, "2410", 118000, 0), line(2, "7010", 0, 100000), line(3, "4720", 0, 18000)]),
      entry("purchase", [line(1, "6010", 50000, 0), line(2, "4710", 9000, 0), line(3, "4010", 0, 59000)]),
      entry("october VAT paid", [line(1, "4720", 54360, 0), line(2, "2610", 0, 54360)]),
    ];
    // The payment pulls the net movement on VAT payable below zero, so it can't be the month's VAT.
    const payable = accountBalances(seed().accounts, entries, NOV).find((b) => b.code === "4720");
    expect((payable?.credit ?? cents(0)) - (payable?.debit ?? cents(0))).toBe(cents(-36360));

    expect(vatDue(invoices, NOV)).toEqual({ period: NOV, amount: cents(9000), dueDate: "2026-12-20" });
    expect(vatDue([], NOV).amount).toBe(cents(0)); // a month with only the payment owes no new VAT
  });

  it("takes the amounts of the AI's questions and actions from the bank and the books", async () => {
    const questions = await getOwnerQuestions(DEMO_COMPANY_ID);
    expect(questions.map((q) => q.amount)).toEqual([cents(10000), cents(23600), cents(47200)]); // Q1 is BNK-005
    const actions = await getAiActions(DEMO_COMPANY_ID, OCT);
    expect(actions.map((a) => [a.entryNo, a.amount])).toEqual([
      ["DEMO-JRN-5", cents(19440)],
      ["JRN-008", cents(236000)],
      ["DEMO-JRN-3", cents(47200)],
    ]);
    expect(await getOwnerQuestions("COMP_01")).toEqual([]);
  });
});

describe("the VAT-rate and NUI checks", () => {
  const invoice = (net: number, vat: number, issueDate = "2026-10-15") => ({ netTotal: cents(net), vatTotal: cents(vat), issueDate });

  it("keeps a copy of the VAT rates that matches the vat_rates rows of the migrations", async () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const sql = readdirSync(dir)
      .filter((file) => file.endsWith(".sql"))
      .sort()
      .map((file) => readFileSync(join(dir, file), "utf8"))
      .join("\n");
    const inserts = sql.match(/insert into public\.vat_rates[^;]*;/g) ?? [];
    const rows = inserts
      .flatMap((statement) => [...statement.matchAll(/\('(\w+)',\s*([\d.]+),\s*'([^']*)',\s*'([^']*)',\s*'(\d{4}-\d{2}-\d{2})'\)/g)])
      .map(([, code, rate, labelSq, labelEn, validFrom]) => ({ code, rate, labelSq, labelEn, validFrom, validTo: null }));
    expect(rows).toHaveLength(4);
    expect(await getVatRates()).toEqual(rows);
  });

  it("accepts an invoice with lines at both 8% and 18%", async () => {
    const rates = await getVatRates();
    expect(hasValidVatRate(invoice(30000, 4400), rates)).toBe(true); // 100,00 at 8% (8,00) and 200,00 at 18% (36,00)
    expect(hasValidVatRate(invoice(30000, 5400), rates)).toBe(true); // everything at 18%
    expect(hasValidVatRate(invoice(30000, 0), rates)).toBe(true); // everything exempt
  });

  it("flags VAT that no mix of the valid rates explains", async () => {
    const rates = await getVatRates();
    expect(hasValidVatRate(invoice(30000, 5406), rates)).toBe(false); // above 18% by more than the 5-cent tolerance
    expect(hasValidVatRate(invoice(30000, 5405), rates)).toBe(true); // inside the tolerance
    expect(hasValidVatRate(invoice(30000, -100), rates)).toBe(false); // negative VAT on a positive net
    expect(hasValidVatRate(invoice(30000, 5400, "2015-08-31"), rates)).toBe(false); // before any rate was in force
  });

  it("handles a credit note, with a negative net, as the mirror image of an invoice", async () => {
    const rates = await getVatRates();
    expect(hasValidVatRate(invoice(-30000, -4400), rates)).toBe(true);
    expect(hasValidVatRate(invoice(-30000, -5406), rates)).toBe(false);
    expect(hasValidVatRate(invoice(-30000, 4400), rates)).toBe(false); // positive VAT on a negative net
    // 0,25 at 18% is 4,5 cents: the half cent rounds away from zero on both sides.
    expect(percentOf(cents(25), "18.00")).toBe(cents(5));
    expect(percentOf(cents(-25), "18.00")).toBe(cents(-5));
  });

  it("checks the NUI of suppliers only: a sale to a customer without a NUI doesn't block VAT step 1", () => {
    const partner = (name: string, kind: "customer" | "supplier", nui: string | null) => ({ id: name, companyId: "C", name, kind, nui });
    const row = (id: string, kind: "sales" | "purchase", partnerId: string): InvoiceRow => ({
      id,
      companyId: "C",
      kind,
      number: id,
      partnerId,
      issueDate: "2026-10-15",
      dueDate: null,
      accountCode: kind === "sales" ? "7010" : "6010",
      netTotal: cents(10000),
      vatTotal: cents(1800),
      grossTotal: cents(11800),
    });
    const partners = [partner("Private person", "customer", null), partner("Supplier with NUI", "supplier", "811234567")];
    const invoices = [row("S1", "sales", "Private person"), row("P1", "purchase", "Supplier with NUI")];
    expect(suppliersWithoutNui(invoices, partners)).toEqual([]);

    const newSupplier = partner("New supplier", "supplier", null);
    expect(suppliersWithoutNui([...invoices, row("P2", "purchase", "New supplier")], [...partners, newSupplier])).toEqual(["New supplier"]);
  });
});
