import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { mockParse } from "./mock-parse";
import { fromParserOutput, rawText, type ParserImportRow, type ParserSummary } from "./parser-shape";
import { createMockImportStore } from "./mock-store";
import { parseBatchTarget, parseStartImport } from "./schema";

const C = "COMP_02";
const ME = "user-1";
const bankFile = { companyId: C, kind: "bank_statement", bankAccountId: "bank-procredit", fileName: "ekstrakti.csv", sizeBytes: 200 };
const STATEMENT = ["data;pershkrimi;shuma;gjendja", "01.11.2026;Qiraja;-120,00;880,00", "03.11.2026;Pagesë nga Market Fusha;1.240,00;2120,00"].join("\n");

describe("parseStartImport", () => {
  it("takes a CSV statement for one bank account, or a chart of accounts for none", () => {
    expect(parseStartImport(bankFile).ok).toBe(true);
    expect(parseStartImport({ ...bankFile, kind: "chart_of_accounts", bankAccountId: null }).ok).toBe(true);
  });

  it.each([
    [{ bankAccountId: null }, "invalid"],
    [{ kind: "chart_of_accounts" }, "invalid"],
    [{ kind: "invoices" }, "invalid"],
    [{ companyId: "../x" }, "invalid"],
    [{ fileName: "ekstrakti.xlsx" }, "fileType"],
    [{ sizeBytes: 0 }, "fileEmpty"],
    [{ sizeBytes: 10 * 1024 * 1024 + 1 }, "fileSize"],
  ])("refuses %o with %s", (change, code) => {
    expect(parseStartImport({ ...bankFile, ...change })).toEqual({ ok: false, code });
  });

  it("checks batch ids", () => {
    expect(parseBatchTarget({ companyId: C, batchId: "6f1c2a9e-0b7d-4a51-9a0e-3c5d2b1f4e88" }).ok).toBe(true);
    expect(parseBatchTarget({ companyId: C, batchId: "a/b" }).ok).toBe(false);
  });
});

// The real parser's output (services/ai/kontix_ai/imports) on the CSV files in fixtures/.
// Regenerate the .parsed.json files when the parser changes (fixtures/make_fixtures.py).
const fixture = (name: string) => ({
  csv: readFileSync(new URL(`./fixtures/${name}.csv`, import.meta.url), "utf8"),
  parsed: JSON.parse(readFileSync(new URL(`./fixtures/${name}.parsed.json`, import.meta.url), "utf8")) as { import_rows: ParserImportRow[]; summary: ParserSummary },
});
const bank = fixture("bank-statement");
const chart = fixture("chart-of-accounts");
// The parser's messages are for logs; the screen shows its own text for the code.
const noMessages = (rows: ParserImportRow[]) => rows.map((r) => (r.error_code === null ? r : { ...r, fields: { ...r.fields, message: "" } }));

describe("fromParserOutput, on the real parser's output", () => {
  it("shows a statement's good rows, bad rows with their cells, and the summary with the currency", () => {
    const view = fromParserOutput(bank.parsed.import_rows, bank.parsed.summary);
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
    const view = fromParserOutput(chart.parsed.import_rows, chart.parsed.summary);
    expect(view.rows.map((r) => [r.fields.code, r.fields.type, r.fields.parent])).toEqual([
      ["1000", "asset", null],
      ["1200.1", "asset", "1000"],
      ["5100", "expense", null],
    ]);
    expect(view.errors.map((e) => e.code)).toEqual(["missing_code", "bad_account_code"]);
    expect(view.summary).toBeNull();
  });
});

describe("mockParse", () => {
  it("gives the same rows, codes, cells and summary as the real parser on the fixtures", () => {
    for (const [kind, f] of [["bank_statement", bank], ["chart_of_accounts", chart]] as const) {
      const result = mockParse(kind, f.csv);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(noMessages(result.importRows)).toEqual(noMessages(f.parsed.import_rows));
      expect(result.summary).toEqual(f.parsed.summary);
    }
  });

  it("flags a balance that doesn't add up, and reads a statement listed newest first", () => {
    const broken = mockParse("bank_statement", "data;shuma;gjendja\n01.11.2026;-10,00;90,00\n02.11.2026;-10,00;70,00");
    expect(broken.ok && broken.importRows.map((r) => [r.row_no, r.error_code])).toEqual([[2, null], [3, "balance_mismatch"]]);
    const newest = mockParse("bank_statement", "data;shuma;gjendja\n02.11.2026;-10,00;80,00\n01.11.2026;-10,00;90,00");
    expect(newest.ok && newest.summary).toMatchObject({ order: "newest_first", opening_balance: "100.00", closing_balance: "80.00" });
  });

  it("refuses a file with the wrong header, an empty one, or one with no rows", () => {
    expect(mockParse("bank_statement", "a;b;c\n1;2;3")).toEqual({ ok: false, code: "bad_header" });
    expect(mockParse("chart_of_accounts", "\n \n")).toEqual({ ok: false, code: "empty_file" });
    expect(mockParse("bank_statement", "date,description,amount\n")).toEqual({ ok: false, code: "no_rows" });
  });

  it("refuses duplicate codes and unknown types in a chart of accounts", () => {
    const result = mockParse("chart_of_accounts", "code;name_sq;type\n2610;Banka;asset\n2610;Dyfish;asset\n7010;Shitje;other");
    expect(result.ok && result.importRows.map((r) => r.error_code)).toEqual([null, "duplicate_row", "bad_type"]);
  });
});

describe("mock import store", () => {
  let store = createMockImportStore({ isMember: (u, c) => u === ME && c === C });
  beforeEach(() => {
    store = createMockImportStore({ isMember: (u, c) => u === ME && c === C });
  });
  const upload = async (text: string) => {
    const p = await store.prepareImport(ME, { ...bankFile, kind: "bank_statement" });
    await store.receiveFile(ME, C, p!.batchId, text);
    await store.fileUploaded(ME, C, p!.batchId);
    return p!.batchId;
  };

  it("goes from upload to a preview, and confirms a clean file once", async () => {
    const id = await upload(STATEMENT);
    expect(await store.getBatch(ME, C, id)).toMatchObject({ status: "ready", errors: [], summary: { lineCount: 2 } });
    expect(await store.confirm(ME, C, id)).toEqual({ ok: true });
    expect(await store.confirm(ME, C, id)).toEqual({ ok: false, code: "done" });
  });

  it("refuses to confirm a file with errors, and saves nothing", async () => {
    const id = await upload("date,description,amount\n31.11.2026,X,5.00\n2026-11-04,OK,-3.50");
    expect(await store.confirm(ME, C, id)).toEqual({ ok: false, code: "hasErrors" });
    expect((await store.getBatch(ME, C, id))?.status).toBe("ready");
    expect(await store.cancel(ME, C, id)).toBe(true);
    expect(await store.confirm(ME, C, id)).toEqual({ ok: false, code: "done" });
  });

  it("marks a refused file as failed, with its code", async () => {
    const id = await upload("x;y\n1;2");
    expect(await store.getBatch(ME, C, id)).toMatchObject({ status: "failed", failureCode: "bad_header" });
    expect(await store.confirm(ME, C, id)).toEqual({ ok: false, code: "notFound" });
  });

  it("shows a user outside the company nothing", async () => {
    const id = await upload(STATEMENT);
    expect(await store.bankAccounts("user-2", C)).toEqual([]);
    expect(await store.prepareImport("user-2", { ...bankFile, kind: "bank_statement" })).toBeNull();
    expect(await store.getBatch("user-2", C, id)).toBeNull();
    expect(await store.confirm("user-2", C, id)).toEqual({ ok: false, code: "notFound" });
    expect(await store.cancel("user-2", C, id)).toBe(false);
  });

  it("refuses an unknown bank account", async () => {
    expect(await store.prepareImport(ME, { ...bankFile, kind: "bank_statement", bankAccountId: "bank-other" })).toBeNull();
  });
});

describe("import actions", () => {
  it("turn errors into codes and never throw", async () => {
    vi.resetModules();
    vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
    vi.doMock("../../lib/supabase/server", () => ({
      createClient: async () => {
        throw new Error("URL and Key are required");
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { startImport } = await import("./actions");
    expect(await startImport(bankFile)).toEqual({ ok: false, code: "failed" });
  });

  it("refuse everything when nobody is signed in", async () => {
    vi.resetModules();
    vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
    vi.doMock("../../lib/supabase/server", () => ({
      createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
    }));
    const { confirmImport, startImport } = await import("./actions");
    expect(await startImport(bankFile)).toEqual({ ok: false, code: "signedOut" });
    expect(await confirmImport({ companyId: C, batchId: "b1" })).toEqual({ ok: false, code: "signedOut" });
  });

  it("wake the worker after the job is queued, and not for a batch that isn't there", async () => {
    vi.resetModules();
    const after = vi.fn();
    vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
    vi.doMock("next/server", () => ({ after }));
    vi.doMock("../../lib/supabase/server", () => ({
      createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: ME } } }) } }),
    }));
    const { wakeWorker } = await import("../ai/wake");
    const { mockImportStore } = await import("./mock-store");
    const { finishUpload } = await import("./actions");
    const target = { companyId: C, batchId: "6f1c2a9e-0b7d-4a51-9a0e-3c5d2b1f4e88" };
    expect(await finishUpload(target)).toEqual({ ok: false, code: "notFound" });
    expect(after).not.toHaveBeenCalled();

    vi.spyOn(mockImportStore, "fileUploaded").mockResolvedValue(true);
    expect(await finishUpload(target)).toEqual({ ok: true, data: null });
    expect(after).toHaveBeenCalledWith(wakeWorker);
  });
});
