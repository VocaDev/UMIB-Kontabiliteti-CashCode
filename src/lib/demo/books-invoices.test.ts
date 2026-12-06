import { describe, expect, it } from "vitest";
import { duplicateInvoices, inPeriod, upToEndOf } from "./books";
import type { InvoiceRow } from "./types";

const invoice = (overrides: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: "i1",
  companyId: "c1",
  kind: "sales",
  number: "F-001",
  partnerId: "p1",
  issueDate: "2026-10-05",
  dueDate: "2026-11-05",
  accountCode: "7010",
  netTotal: BigInt(10000),
  vatTotal: BigInt(1800),
  grossTotal: BigInt(11800),
  ...overrides,
});

describe("duplicateInvoices", () => {
  it("returns an empty array for no invoices", () => {
    expect(duplicateInvoices([])).toEqual([]);
  });
  it("returns an empty array for a single invoice", () => {
    expect(duplicateInvoices([invoice()])).toEqual([]);
  });
  it("identifies the second copy and preserves reference", () => {
    const first = invoice({ id: "i1" });
    const copy = invoice({ id: "i2" });
    const res = duplicateInvoices([first, copy]);
    expect(res).toEqual([copy]);
    expect(res[0]).toBe(copy);
  });
  it("returns all copies after the first for three identical invoices", () => {
    const a = invoice({ id: "i1" });
    const b = invoice({ id: "i2" });
    const c = invoice({ id: "i3" });
    expect(duplicateInvoices([a, b, c])).toEqual([b, c]);
  });
  it("returns correct duplicates for two separate pairs", () => {
    const a1 = invoice({ id: "i1" });
    const b1 = invoice({ id: "i2", number: "F-002" });
    const a2 = invoice({ id: "i3" });
    const b2 = invoice({ id: "i4", number: "F-002" });
    expect(duplicateInvoices([a1, b1, a2, b2])).toEqual([a2, b2]);
  });
  it("compares numbers case-insensitively and trims whitespace", () => {
    const first = invoice({ id: "i1", number: "F-001" });
    const copy = invoice({ id: "i2", number: "  f-001 " });
    expect(duplicateInvoices([first, copy])).toEqual([copy]);
  });
  it("does not consider non-duplicate invoices", () => {
    const base = invoice({ id: "i1" });
    const diffPartner = invoice({ id: "i2", partnerId: "p2" });
    const diffKind = invoice({ id: "i3", kind: "purchase" });
    const diffNumber = invoice({ id: "i4", number: "F-002" });
    const diffTotal = invoice({ id: "i5", grossTotal: BigInt(11801) });
    expect(duplicateInvoices([base, diffPartner, diffKind, diffNumber, diffTotal])).toEqual([]);
  });
  it("ignores issue date differences", () => {
    const first = invoice({ id: "i1", issueDate: "2026-10-05" });
    const copy = invoice({ id: "i2", issueDate: "2026-10-20" });
    expect(duplicateInvoices([first, copy])).toEqual([copy]);
  });
});

describe("inPeriod", () => {
  const period = { year: 2026, month: 10 };
  it("returns true for dates within the month", () => {
    expect(inPeriod("2026-10-05", period)).toBe(true);
    expect(inPeriod("2026-10-31", period)).toBe(true);
    expect(inPeriod("2026-01-15", { year: 2026, month: 1 })).toBe(true);
  });
  it("returns false for dates outside the month", () => {
    expect(inPeriod("2026-09-30", period)).toBe(false);
    expect(inPeriod("2026-11-01", period)).toBe(false);
    expect(inPeriod("2025-10-05", period)).toBe(false);
    expect(inPeriod("2026-02-15", { year: 2026, month: 1 })).toBe(false);
  });
});

describe("upToEndOf", () => {
  const period = { year: 2026, month: 10 };
  it("returns true for dates up to and including the period month", () => {
    expect(upToEndOf("2026-10-31", period)).toBe(true);
    expect(upToEndOf("2026-09-30", period)).toBe(true);
    expect(upToEndOf("2025-12-31", period)).toBe(true);
    expect(upToEndOf("2026-01-31", { year: 2026, month: 2 })).toBe(true);
  });
  it("returns false for dates after the period month", () => {
    expect(upToEndOf("2026-11-01", period)).toBe(false);
    expect(upToEndOf("2027-01-01", period)).toBe(false);
  });
});
