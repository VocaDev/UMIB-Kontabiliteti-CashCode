// The open drafts that Muaji lists (#388): the ones period_checklist counts, with their amounts in cents.
import { expect, it, vi } from "vitest";
import type { MonthClose } from "./close";
import { getOpenDrafts } from "./open-drafts";

const rows: Record<string, unknown[]> = {
  entry_drafts: [
    { id: "d2", source: "manual", entry_date: "2026-10-09", description: "Rryma", lines: [{ debit: "100.00" }, { debit: "18.00" }, { debit: "0.00" }] },
    { id: "d1", source: "ai", entry_date: "2026-10-03", description: "Druri Plus", lines: [] },
  ],
  invoices: [
    { id: "i1", kind: "purchase", issue_date: "2026-10-05", number: "F-77", partner: { name: "Mulliri" }, lines: [{ net: "0.10", vat: "0.02" }] },
    { id: "i2", kind: "sales", issue_date: "2026-10-31", number: "draft-1f", partner: { name: "Bjeshka" }, lines: [] },
  ],
};
const calls: unknown[][] = [];
const from = vi.fn((table: string) => {
  const query: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => resolve({ data: rows[table], error: null }) };
  for (const m of ["select", "eq", "gte", "lte", "order", "range", "overrideTypes"]) query[m] = (...args: unknown[]) => { calls.push([table, m, ...args]); return query; };
  return query;
});
const context = { db: { from }, company: { id: "c1" }, period: { id: "p", year: 2026, month: 10, status: "open" } } as never;
const close = (over: object) => ({ status: "open", checklist: { openDrafts: 0, draftInvoices: 0, ...over } }) as MonthClose;

it("lists the month's drafts and draft invoices by date, with their amounts", async () => {
  expect(await getOpenDrafts(context, close({ openDrafts: 2, draftInvoices: 2 }))).toEqual([
    { id: "d1", kind: "ai", date: "2026-10-03", text: "Druri Plus", amount: null },
    { id: "i1", kind: "purchase", date: "2026-10-05", text: "Mulliri · F-77", amount: BigInt(12) },
    { id: "d2", kind: "entry", date: "2026-10-09", text: "Rryma", amount: BigInt(11800) },
    // A sale's draft number is an internal one, so it isn't shown.
    { id: "i2", kind: "sales", date: "2026-10-31", text: "Bjeshka", amount: null },
  ]);
  for (const [table, date] of [["entry_drafts", "entry_date"], ["invoices", "issue_date"]]) {
    for (const call of [["eq", "company_id", "c1"], ["eq", "status", "draft"], ["gte", date, "2026-10-01"], ["lte", date, "2026-10-31"]]) expect(calls).toContainEqual([table, ...call]);
  }
});

it("reads nothing when the checklist counts none, or the month is sealed", async () => {
  from.mockClear();
  expect(await getOpenDrafts(context, close({}))).toEqual([]);
  expect(await getOpenDrafts(context, { status: "sealed", sealedAt: null, reason: null, monthHash: null } as never)).toEqual([]);
  expect(from).not.toHaveBeenCalled();
});
