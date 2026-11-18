import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockParse } from "./mock-parse";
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

describe("mockParse", () => {
  it("reads a statement, with amounts as strings and the balances", () => {
    expect(mockParse("bank_statement", STATEMENT)).toEqual({
      ok: true,
      rows: [
        { rowNo: 2, fields: { booking_date: "2026-11-01", description: "Qiraja", amount: "-120.00", balance: "880.00" } },
        { rowNo: 3, fields: { booking_date: "2026-11-03", description: "Pagesë nga Market Fusha", amount: "1240.00", balance: "2120.00" } },
      ],
      errors: [],
      summary: { openingBalance: "1000.00", closingBalance: "2120.00", fromDate: "2026-11-01", toDate: "2026-11-03", lineCount: 2 },
    });
  });

  it("keeps the good rows and gives each bad row its code", () => {
    const text = ["date,description,amount", "31.11.2026,X,5.00", "2026-11-02,Y,abc", "2026-11-03,Z,0", "2026-11-04,OK,-3.50"].join("\n");
    const result = mockParse("bank_statement", text);
    expect(result.ok && result.errors.map((e) => [e.rowNo, e.code])).toEqual([
      [2, "bad_date"],
      [3, "bad_amount"],
      [4, "zero_amount"],
    ]);
    expect(result.ok && result.rows.map((r) => r.rowNo)).toEqual([5]);
  });

  it("refuses a file with the wrong header, or an empty one", () => {
    expect(mockParse("bank_statement", "a;b;c\n1;2;3")).toEqual({ ok: false, code: "bad_header" });
    expect(mockParse("chart_of_accounts", "\n \n")).toEqual({ ok: false, code: "empty_file" });
  });

  it("reads a chart of accounts and refuses duplicates and unknown types", () => {
    const text = ["code;name_sq;name_en;type", "2610;Banka ProCredit;ProCredit bank;asset", "2610;Dyfish;;asset", "6020;Qiraja;;shpenzim", "7010;Shitje;;other"].join("\n");
    const result = mockParse("chart_of_accounts", text);
    expect(result.ok && result.rows.map((r) => [r.fields.code, r.fields.type])).toEqual([
      ["2610", "asset"],
      ["6020", "expense"],
    ]);
    expect(result.ok && result.errors.map((e) => e.code)).toEqual(["duplicate_row", "bad_type"]);
  });

  it("uses the parser's codes for a missing or bad account code, and for a file with no rows", () => {
    const result = mockParse("chart_of_accounts", "code;name_sq;type\n;Pa kod;asset\n26A;Kod i gabuar;asset");
    expect(result.ok && result.errors.map((e) => e.code)).toEqual(["missing_code", "bad_account_code"]);
    expect(mockParse("bank_statement", "date,description,amount\n")).toEqual({ ok: false, code: "no_rows" });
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
});
