// countLedgerPurchaseRows (B32) against a fake Supabase client that records each query.
import { describe, expect, it } from "vitest";
import { countLedgerPurchaseRows } from "./queries";

type Call = { table: string; steps: [string, unknown[]][] };

function fakeDb(bookIds: string[], notInvoice: Set<string>) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const call: Call = { table, steps: [] };
      calls.push(call);
      const query = new Proxy({}, {
        get(_, name: string) {
          if (name === "then") {
            const ids = (call.steps.find(([step]) => step === "in")?.[1][1] as string[]) ?? [];
            const data = table === "vat_purchase_book"
              ? bookIds.map((entry_id) => ({ entry_id }))
              : ids.filter((id) => notInvoice.has(id)).map((id) => ({ id }));
            return (resolve: (value: unknown) => void) => resolve({ data, error: null });
          }
          return (...args: unknown[]) => { call.steps.push([name, args]); return query; };
        },
      });
      return query;
    },
  };
  return { db, calls };
}

const context = (db: unknown) => ({ db, company: { id: "c1" }, period: { id: "p", year: 2026, month: 12, status: "open" } }) as never;

describe("countLedgerPurchaseRows", () => {
  it("counts the month's purchase book rows whose entry is not a supplier invoice", async () => {
    const { db, calls } = fakeDb(["e1", "e2", "e2", "e3"], new Set(["e2", "e3"]));
    expect(await countLedgerPurchaseRows(context(db))).toBe(2);
    const [book, entries] = calls;
    expect(book.table).toBe("vat_purchase_book");
    expect(book.steps).toContainEqual(["gte", ["entry_date", "2026-12-01"]]);
    expect(book.steps).toContainEqual(["lte", ["entry_date", "2026-12-31"]]);
    expect(entries.table).toBe("journal_entries");
    expect(entries.steps).toContainEqual(["in", ["id", ["e1", "e2", "e3"]]]);
    expect(entries.steps).toContainEqual(["neq", ["source", "invoice"]]);
  });

  it("asks nothing more when the book is empty", async () => {
    const { db, calls } = fakeDb([], new Set());
    expect(await countLedgerPurchaseRows(context(db))).toBe(0);
    expect(calls.map((call) => call.table)).toEqual(["vat_purchase_book"]);
  });
});
