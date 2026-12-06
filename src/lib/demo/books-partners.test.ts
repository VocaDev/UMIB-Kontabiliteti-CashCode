import { describe, expect, it } from "vitest";
import { bankSummary, partnerLedger } from "./books";
import type { AccountBalance, BankLine, Invoice, Partner, Why } from "./types";

const OCT = { year: 2026, month: 10 };

const partner = (id: string, kind: Partner["kind"] = "customer"): Partner => ({ id, companyId: "c1", name: `Partner ${id}`, kind, nui: null });

const invoice = (id: string, partnerId: string, gross: number, kind: Invoice["kind"] = "sales"): Invoice => ({
  id,
  companyId: "c1",
  kind,
  number: id.toUpperCase(),
  partnerId,
  partnerName: `Partner ${partnerId}`,
  issueDate: "2026-10-01",
  dueDate: "2026-10-31",
  accountCode: "7010",
  netTotal: BigInt(gross),
  vatTotal: BigInt(0),
  grossTotal: BigInt(gross),
  amountPaid: BigInt(0),
  amountOpen: BigInt(gross),
  daysOverdue: 0,
});

const bankLine = (id: string, bookingDate: string, amount: number, matchedInvoiceId: string | null, matchedEntryId: string | null = null): BankLine => ({
  id,
  companyId: "c1",
  bookingDate,
  description: `Line ${id}`,
  amount: BigInt(amount),
  matchedInvoiceId,
  matchedEntryId,
});

describe("partnerLedger", () => {
  const s1 = invoice("s1", "p1", 118000);
  const s2 = invoice("s2", "p1", 23600);
  const other = invoice("x9", "p2", 5000);
  const lines = [
    bankLine("b1", "2026-10-10", 50000, "s1"),
    bankLine("b2", "2026-10-20", 30000, "s1"),
    bankLine("b3", "2026-11-02", 23600, "s2"),
    bankLine("b4", "2026-10-12", 99999, "x9"),
    bankLine("b5", "2026-10-15", 7777, null),
  ];

  it("computes invoiced, paid and open totals", () => {
    const ledger = partnerLedger(partner("p1"), [s1, s2, other], lines, OCT);
    expect(ledger.invoiced).toBe(BigInt(141600));
    expect(ledger.paid).toBe(BigInt(80000));
    expect(ledger.open).toBe(BigInt(61600));
  });

  it("includes only the partner's invoices", () => {
    const ledger = partnerLedger(partner("p1"), [s1, s2, other], lines, OCT);
    expect(ledger.invoices).toEqual([s1, s2]);
    expect(ledger.partner.id).toBe("p1");
  });

  it("lists matched payments with correct amounts", () => {
    const ledger = partnerLedger(partner("p1"), [s1, s2, other], lines, OCT);
    expect(ledger.payments).toEqual([
      { id: "b1", date: "2026-10-10", description: "Line b1", amount: BigInt(50000), invoiceId: "s1" },
      { id: "b2", date: "2026-10-20", description: "Line b2", amount: BigInt(30000), invoiceId: "s1" },
    ]);
  });

  it("excludes payments outside period or partner", () => {
    const ledger = partnerLedger(partner("p1"), [s1, s2, other], lines, OCT);
    const ids = ledger.payments.map(p => p.id);
    expect(ids).not.toContain("b3");
    expect(ids).not.toContain("b4");
    expect(ids).not.toContain("b5");
  });

  it("counts payments only up to the period end", () => {
    const paidWithin = partnerLedger(partner("p1"), [s2], [bankLine("b6", "2026-10-31", 1000, "s2")], OCT).paid;
    const paidAfter = partnerLedger(partner("p1"), [s2], [bankLine("b7", "2026-11-01", 1000, "s2")], OCT).paid;
    expect(paidWithin).toBe(BigInt(1000));
    expect(paidAfter).toBe(BigInt(0));
  });

  it("converts supplier payments to positive amounts", () => {
    const bill = invoice("u1", "p3", 11800, "purchase");
    const ledger = partnerLedger(partner("p3", "supplier"), [bill], [bankLine("b8", "2026-10-15", -11800, "u1")], OCT);
    expect(ledger.payments[0].amount).toBe(BigInt(11800));
    expect(ledger.paid).toBe(BigInt(11800));
    expect(ledger.open).toBe(BigInt(0));
  });

  it("handles overpayment resulting in negative open", () => {
    const ledger = partnerLedger(partner("p1"), [invoice("s5", "p1", 10000)], [bankLine("b9", "2026-10-05", 12000, "s5")], OCT);
    expect(ledger.open).toBe(BigInt(-2000));
  });

  it("returns empty arrays when partner has no invoices", () => {
    const ledger = partnerLedger(partner("p9"), [s1, other], lines, OCT);
    expect(ledger.invoices).toEqual([]);
    expect(ledger.payments).toEqual([]);
    expect(ledger.invoiced).toBe(BigInt(0));
    expect(ledger.paid).toBe(BigInt(0));
    expect(ledger.open).toBe(BigInt(0));
  });
});

describe("bankSummary", () => {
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

  const lines = [
    bankLine("l1", "2026-10-03", 100000, null, "e1"),
    bankLine("l2", "2026-10-15", -25000, null),
    bankLine("l3", "2026-10-20", 4000, null),
    bankLine("l4", "2026-11-05", 9999, null),
  ];

  const why: Why = { kind: "rule", text: { sq: "Rregull", en: "Rule" }, confidence: null };

  it("calculates bank balance excluding post-period lines", () => {
    const summary = bankSummary([balance("2610", 100000)], lines, {}, OCT);
    expect(summary.bankBalance).toBe(BigInt(79000));
  });

  it("provides book balance from the matching account", () => {
    const summary1 = bankSummary([balance("2610", 100000), balance("2650", 5)], lines, {}, OCT);
    const summary2 = bankSummary([balance("2650", 5)], lines, {}, OCT);
    expect(summary1.bookBalance).toBe(BigInt(100000));
    expect(summary2.bookBalance).toBe(BigInt(0));
  });

  it("matches bank and book balances with unexplained offset", () => {
    const summary = bankSummary([balance("2610", 100000)], lines, {}, OCT);
    expect(summary.unexplained).toBe(BigInt(-21000));
    expect(summary.bookBalance + summary.unexplained).toBe(summary.bankBalance);
  });

  it("identifies matched and unmatched line ids", () => {
    const summary = bankSummary([balance("2610", 100000)], lines, {}, OCT);
    expect(summary.matched.map(l => l.id)).toEqual(["l1"]);
    expect(summary.unmatched.map(l => l.id)).toEqual(["l2", "l3"]);
  });

  it("attaches reasons to unmatched lines", () => {
    const summary = bankSummary([balance("2610", 100000)], lines, { l2: why }, OCT);
    expect(summary.unmatched[0].why).toBe(why);
    expect(summary.unmatched[1].why).toBeNull();
    expect(summary.matched[0].why).toBeNull();
  });

  it("returns zero balances and empty arrays when no data", () => {
    const summary = bankSummary([], [], {}, OCT);
    expect(summary.bankBalance).toBe(BigInt(0));
    expect(summary.unexplained).toBe(BigInt(0));
    expect(summary.matched).toEqual([]);
    expect(summary.unmatched).toEqual([]);
  });
});
