import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fromParserOutput, rawText, type ParserImportRow, type ParserSummary } from "./parser-shape";
import { parseBatchTarget, parseStartImport } from "./schema";

const after = vi.fn();
const revalidatePath = vi.fn();
const getUser = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/server", () => ({ after }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
const store = { prepareImport: vi.fn(), queueImport: vi.fn(), getBatch: vi.fn(), confirm: vi.fn(), cancel: vi.fn() };
vi.mock("./store", () => ({ store }));

const { createSupabaseStore } = await vi.importActual<typeof import("./supabase-store")>("./supabase-store");
const { cancelImport, confirmImport, finishUpload, readImport, startImport } = await import("./actions");
const { wakeWorker } = await import("../ai/wake");

const C = "11111111-1111-4111-8111-111111111111";
const A = "22222222-2222-4222-8222-222222222222";
const B = "33333333-3333-4333-8333-333333333333";
const bankFile = { companyId: C, kind: "bank_statement", bankAccountId: A, fileName: "ekstrakti.csv", sizeBytes: 200 };
const target = { companyId: C, batchId: B };

describe("parseStartImport", () => {
  it("takes a CSV statement for one bank account, or a chart of accounts for none", () => {
    expect(parseStartImport(bankFile).ok).toBe(true);
    expect(parseStartImport({ ...bankFile, kind: "chart_of_accounts", bankAccountId: null }).ok).toBe(true);
    expect(parseStartImport({ ...bankFile, kind: "opening_balances", bankAccountId: null, fileName: "gjendja.csv" }))
      .toEqual({ ok: true, data: { companyId: C, kind: "opening_balances", bankAccountId: null, fileName: "gjendja.csv", sizeBytes: 200 } });
    expect(parseStartImport({ ...bankFile, kind: "opening_balances" })).toEqual({ ok: false, code: "invalid" });
  });

  it.each([
    [{ bankAccountId: null }, "invalid"],
    [{ bankAccountId: "bank-procredit" }, "invalid"],
    [{ kind: "chart_of_accounts" }, "invalid"],
    [{ kind: "invoices" }, "invalid"],
    [{ companyId: "COMP_02" }, "invalid"],
    [{ fileName: "ekstrakti.xlsx" }, "fileType"],
    [{ sizeBytes: 0 }, "fileEmpty"],
    [{ sizeBytes: 10 * 1024 * 1024 + 1 }, "fileSize"],
  ])("refuses %o with %s", (change, code) => {
    expect(parseStartImport({ ...bankFile, ...change })).toEqual({ ok: false, code });
  });

  it("takes only UUIDs as batch ids", () => {
    expect(parseBatchTarget(target).ok).toBe(true);
    expect(parseBatchTarget({ companyId: C, batchId: "b1" }).ok).toBe(false);
  });
});

// The real parser's output (services/ai/kontix_ai/imports) on the CSV files in fixtures/: the
// import job stores exactly this. Regenerate the .parsed.json files when the parser changes
// (fixtures/make_fixtures.py).
const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.parsed.json`, import.meta.url), "utf8")) as { import_rows: ParserImportRow[]; summary: ParserSummary };
const bank = fixture("bank-statement");
const chart = fixture("chart-of-accounts");

describe("fromParserOutput, on the real parser's output", () => {
  it("shows a statement's good rows, bad rows with their cells, and the summary with the currency", () => {
    const view = fromParserOutput(bank.import_rows, bank.summary);
    expect(view.rows.map((r) => [r.rowNo, r.fields.amount, r.fields.counterparty])).toEqual([
      [2, "-120.00", "Pronat Gashi SH.P.K."],
      [3, "350.50", "Klienti Berisha"],
      [4, "-2.00", null],
    ]);
    expect(view.errors.map((e) => [e.rowNo, e.code, rawText(e)])).toEqual([
      [5, "bad_date", "xx.11.2026"],
      [6, "missing_amount", "05.11.2026 · 05.11.2026 · Pa shumë · REF-005 · 2.223,50"],
    ]);
    expect(view.summary).toEqual({
      openingBalance: "2000.00",
      closingBalance: "2228.50",
      currency: "EUR",
      iban: null,
      fromDate: "2026-11-02",
      toDate: "2026-11-03",
      lineCount: 3,
      order: "oldest_first",
    });
  });

  it("reads a chart of accounts with dotted codes and parents, and has no summary for it", () => {
    const view = fromParserOutput(chart.import_rows, chart.summary);
    expect(view.rows.map((r) => [r.fields.code, r.fields.type, r.fields.parent])).toEqual([
      ["1000", "asset", null],
      ["1200.1", "asset", "1000"],
      ["5100", "expense", null],
    ]);
    expect(view.errors.map((e) => e.code)).toEqual(["missing_code", "bad_account_code"]);
    expect(view.summary).toBeNull();
  });
});

/** A fake client: each table answers every query with its result; rpc answers by name. Calls are recorded. */
function fakeClient(tables: Record<string, { data: unknown; error: unknown }> = {}, rpc: Record<string, { data: unknown; error: unknown }> = {}) {
  const calls: unknown[][] = [];
  const db = {
    from: (table: string) => {
      calls.push(["from", table]);
      const result = tables[table] ?? { data: [], error: null };
      const query: Record<string, unknown> = {};
      for (const m of ["select", "insert", "update", "eq", "order", "range", "single", "maybeSingle"]) {
        query[m] = (...args: unknown[]) => {
          calls.push([m, ...args]);
          return query;
        };
      }
      query.then = (resolve: (v: unknown) => void) => resolve(result);
      return query;
    },
    rpc: async (name: string, args: unknown) => {
      calls.push(["rpc", name, args]);
      return rpc[name] ?? { data: null, error: null };
    },
  };
  return { calls, store: createSupabaseStore({ client: async () => db as never }) };
}

const batchRow = { id: B, company_id: C, kind: "bank_statement", file_name: "ekstrakti.csv", status: "ready", failure_code: null, summary: bank.summary };

describe("supabase import store", () => {
  const start = { companyId: C, kind: "bank_statement" as const, bankAccountId: A, fileName: "ekstrakti.csv", sizeBytes: 200 };

  it("writes the batch and points the upload at {company}/{batch}", async () => {
    const db = fakeClient({ import_batches: { data: { id: B }, error: null } });
    expect(await db.store.prepareImport(start)).toEqual({ batchId: B, path: `${C}/${B}` });
    expect(db.calls).toContainEqual(["insert", { company_id: C, kind: "bank_statement", bank_account_id: A, file_name: "ekstrakti.csv" }]);
  });

  it.each(["42501", "23503"])("gives nothing when the database refuses the batch (%s)", async (code) => {
    const db = fakeClient({ import_batches: { data: null, error: { code } } });
    expect(await db.store.prepareImport(start)).toBeNull();
  });

  it("queues the import job through queue_import", async () => {
    const db = fakeClient();
    expect(await db.store.queueImport(B)).toBe(true);
    expect(db.calls).toContainEqual(["rpc", "queue_import", { p_batch_id: B }]);
    const refused = fakeClient({}, { queue_import: { data: null, error: { code: "P0001", message: "KX006" } } });
    expect(await refused.store.queueImport(B)).toBe(false);
    const broken = fakeClient({}, { queue_import: { data: null, error: { code: "PGRST202" } } });
    await expect(broken.store.queueImport(B)).rejects.toThrow("queue_import failed");
  });

  it("reads a batch of the company with its rows, errors and summary", async () => {
    const db = fakeClient({ import_batches: { data: batchRow, error: null }, import_rows: { data: bank.import_rows, error: null } });
    const view = await db.store.getBatch(C, B);
    expect(view).toMatchObject({ id: B, companyId: C, status: "ready", fileName: "ekstrakti.csv", summary: { openingBalance: "2000.00", lineCount: 3 } });
    expect(view?.rows).toHaveLength(3);
    expect(view?.errors).toHaveLength(2);
    // The batch and the rows are both read for this company only.
    expect(db.calls.filter((c) => c[0] === "eq" && c[1] === "company_id")).toEqual([["eq", "company_id", C], ["eq", "company_id", C]]);
  });

  it("doesn't read rows while the job is reading, and shows nothing of another company's batch", async () => {
    const db = fakeClient({ import_batches: { data: { ...batchRow, status: "reading", summary: {} }, error: null } });
    expect(await db.store.getBatch(C, B)).toMatchObject({ status: "reading", rows: [], errors: [], summary: null });
    expect(db.calls).not.toContainEqual(["from", "import_rows"]);
    expect(await fakeClient({ import_batches: { data: null, error: null } }).store.getBatch(C, B)).toBeNull();
  });

  it("confirms through confirm_import and returns how many rows were added", async () => {
    const db = fakeClient({}, { confirm_import: { data: 2, error: null } });
    expect(await db.store.confirm(B)).toEqual({ ok: true, added: 2 });
    expect(db.calls).toEqual([["rpc", "confirm_import", { p_batch_id: B }]]);
  });

  it.each([["KX006", "notFound"], ["KX010", "alreadyImported"], ["KX015", "notReady"]])("turns %s into %s", async (message, code) => {
    const db = fakeClient({}, { confirm_import: { data: null, error: { code: "P0001", message } } });
    expect(await db.store.confirm(B)).toEqual({ ok: false, code });
  });

  it("cancels only a batch that is still open", async () => {
    const db = fakeClient({ import_batches: { data: [{ id: B }], error: null } });
    expect(await db.store.cancel(C, B)).toBe(true);
    expect(db.calls).toContainEqual(["update", { status: "cancelled" }]);
    expect(await fakeClient({ import_batches: { data: [], error: null } }).store.cancel(C, B)).toBe(false);
  });
});

describe("import actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("refuse everything when nobody is signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    for (const action of [startImport, finishUpload, readImport, confirmImport, cancelImport]) {
      expect(await action(action === startImport ? bankFile : target)).toEqual({ ok: false, code: "signedOut" });
    }
    expect(store.prepareImport).not.toHaveBeenCalled();
    expect(store.confirm).not.toHaveBeenCalled();
  });

  it("turn an unexpected error into failed and never throw", async () => {
    store.getBatch.mockRejectedValue(new Error("down"));
    expect(await readImport(target)).toEqual({ ok: false, code: "failed" });
  });

  it("don't reach the store with bad input", async () => {
    expect(await startImport({ ...bankFile, companyId: "x" })).toEqual({ ok: false, code: "invalid" });
    expect(await confirmImport({})).toEqual({ ok: false, code: "invalid" });
    expect(store.prepareImport).not.toHaveBeenCalled();
    expect(store.confirm).not.toHaveBeenCalled();
  });

  it("wake the worker only after the job is queued", async () => {
    store.getBatch.mockResolvedValue({ id: B, status: "uploading" });
    store.queueImport.mockResolvedValue(false);
    expect(await finishUpload(target)).toEqual({ ok: false, code: "notFound" });
    expect(after).not.toHaveBeenCalled();
    store.queueImport.mockResolvedValue(true);
    expect(await finishUpload(target)).toEqual({ ok: true, data: null });
    expect(after).toHaveBeenCalledWith(wakeWorker);
  });

  it("don't queue or confirm a batch that isn't the company's", async () => {
    store.getBatch.mockResolvedValue(null);
    expect(await finishUpload(target)).toEqual({ ok: false, code: "notFound" });
    expect(await confirmImport(target)).toEqual({ ok: false, code: "notFound" });
    expect(store.queueImport).not.toHaveBeenCalled();
    expect(store.confirm).not.toHaveBeenCalled();
  });

  it("refresh Banka and the chart after a confirmation, and only then", async () => {
    store.getBatch.mockResolvedValue({ id: B, status: "ready" });
    store.confirm.mockResolvedValue({ ok: false, code: "alreadyImported" });
    expect(await confirmImport(target)).toEqual({ ok: false, code: "alreadyImported" });
    expect(revalidatePath).not.toHaveBeenCalled();
    store.confirm.mockResolvedValue({ ok: true, added: 3 });
    expect(await confirmImport(target)).toEqual({ ok: true, data: { added: 3 } });
    expect(revalidatePath).toHaveBeenCalledWith("/business-bank");
    expect(revalidatePath).toHaveBeenCalledWith("/chart-of-accounts");
  });

  it("say done when there is nothing left to cancel", async () => {
    store.cancel.mockResolvedValue(false);
    expect(await cancelImport(target)).toEqual({ ok: false, code: "done" });
  });
});
