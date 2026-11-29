import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import { unzip } from "./xlsx-read.test-helper";

const resolveBusinessPeriod = vi.fn();
const getJournal = vi.fn();
const getChart = vi.fn();
vi.mock("../periods/queries", () => ({ resolveBusinessPeriod: () => resolveBusinessPeriod() }));
vi.mock("../ledger/queries", () => ({ getJournal: (context: unknown) => getJournal(context), getChart: (context: unknown) => getChart(context) }));
vi.mock("../../components/business/i18n", () => ({ serverT: async () => ({ lang: "sq", t: (key: string) => key }) }));

const { exportVatBook: GET, exportJournal, exportTrialBalance, exportIncomeStatement, exportBalanceSheet, exportAccountCard } = await import("./routes");

const october = { id: "october", year: 2026, month: 10, status: "open" } as const;
const september = { id: "september", year: 2026, month: 9, status: "sealed" } as const;
const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };

function ready(fetch: typeof globalThis.fetch, vatRegistered = true) {
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  return { status: "ready", db, company: { ...company, vat_registered: vatRegistered }, role: "admin",
    memberships: [], period: october, periods: [october, september] };
}

const request = (query: string) => new Request(`https://kontix.test/api/export/vat-books?${query}`);
beforeEach(() => {
  resolveBusinessPeriod.mockReset();
  getChart.mockReset();
});

it("exports a localized account card with exact balances for the member's selected month", async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/journal_lines");
    expect(url.searchParams.get("company_id")).toBe("eq.company-a");
    expect(url.searchParams.get("journal_entries.period_id")).toBe("eq.september");
    expect(url.searchParams.get("account_id")).toBe("eq.bank");
    expect(url.searchParams.get("order")).toBe("entry_id.asc,line_no.asc");
    return Response.json([{ id: "line", line_no: 1, debit: "2.23", credit: "0.00",
      journal_entries: { seq: "1", entry_date: "2026-09-05", entry_no: "RK-1", description: "Përshkrimi" } }]);
  });
  resolveBusinessPeriod.mockResolvedValue({ ...ready(fetch), role: "owner" });
  getChart.mockResolvedValue({ balances: [{ id: "bank", code: "2610", nameSq: "Banka", nameEn: "Bank",
    opening: BigInt("90071992547409999"), debit: BigInt(223), credit: BigInt(0), closing: BigInt("90071992547410222") }] });
  const url = "https://kontix.test/api/export/account-card?period=2026-09&account=";
  expect((await exportAccountCard(new Request(`${url}foreign&format=xlsx`))).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
  const csv = await exportAccountCard(new Request(`${url}2610&format=csv`));
  expect(await csv.text()).toContain("05.09.2026,RK-1,Përshkrimi,2.23,0.00,900719925474102.22");
  const excel = await exportAccountCard(new Request(`${url}2610&format=xlsx`));
  expect(excel.status).toBe(200);
  expect(await sheetOf(excel)).toContain("900719925474102.22");
});

it("reads only the open company's book of the month asked for", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const target = new URL(String(url));
    expect(target.pathname).toBe("/rest/v1/vat_sales_book");
    expect(target.searchParams.get("company_id")).toBe("eq.company-a");
    expect(target.searchParams.getAll("entry_date")).toEqual(["gte.2026-09-01", "lte.2026-09-30"]);
    expect(target.searchParams.has("year") || target.searchParams.has("month")).toBe(false);
    expect(target.searchParams.get("select")).toContain("c10a::text");
    return Response.json([{ entry_date: "2026-09-12", document_no: "SH-2026-0003", partner_name: "Klienti",
      partner_nui: "810000001", partner_vat_number: null, c12: "100.00", k1: "18.00", c30: "18.00" }]);
  });
  resolveBusinessPeriod.mockResolvedValue(ready(fetch));
  const response = await GET(request("book=sales&period=2026-09"));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="export.file.sales-2026-09.csv"');
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // the UTF-8 BOM
  const body = new TextDecoder().decode(bytes);
  expect(body.startsWith("1,2,3,4,5,9,10a,")).toBe(true);
  expect(body).toContain("\r\n12.09.2026,SH-2026-0003,Klienti,810000001,,0.00,");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("writes the 0 row when the month has no VAT rows", async () => {
  resolveBusinessPeriod.mockResolvedValue(ready(vi.fn(async () => Response.json([]))));
  const body = await (await GET(request("book=purchases"))).text();
  expect(body.split("\r\n")[1]).toBe(`31.10.2026,,,0,,${Array(23).fill("0.00").join(",")}`);
});

it("refuses a signed-out user, a month of another company and an unknown book, and reads nothing", async () => {
  const fetch = vi.fn();
  resolveBusinessPeriod.mockResolvedValue({ status: "signedOut" });
  expect((await GET(request("book=sales"))).status).toBe(401);
  resolveBusinessPeriod.mockResolvedValue({ status: "noCompany" });
  expect((await GET(request("book=sales"))).status).toBe(404);
  resolveBusinessPeriod.mockResolvedValue(ready(fetch));
  expect((await GET(request("book=sales&period=2025-10"))).status).toBe(404);
  expect((await GET(request("book=both"))).status).toBe(400);
  expect((await GET(request("period=2026-10"))).status).toBe(400);
  expect((await GET(request("book=sales&format=pdf"))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it("has no VAT books for a company that isn't VAT-registered", async () => {
  const fetch = vi.fn();
  resolveBusinessPeriod.mockResolvedValue(ready(fetch, false));
  expect((await GET(request("book=sales"))).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

it("answers 500 without details when the database fails", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  resolveBusinessPeriod.mockResolvedValue(ready(vi.fn(async () => Response.json({ code: "42501", message: "denied" }, { status: 403 }))));
  const response = await GET(request("book=sales"));
  expect(response.status).toBe(500);
  expect(await response.text()).toBe("");
  expect(error).toHaveBeenCalledWith("Could not export", "42501");
  error.mockRestore();
});

it("exports the journal and the trial balance of the month asked for", async () => {
  resolveBusinessPeriod.mockResolvedValue(ready(vi.fn()));
  getJournal.mockResolvedValue([{ entry_no: "RK-2026-0001", entry_date: "2026-09-05", description: "Shitje",
    lines: [{ account: { code: "2610", name_sq: "Banka", name_en: "Bank" }, debit: BigInt(11800), credit: BigInt(0) },
      { account: { code: "7010", name_sq: "Shitja", name_en: null }, debit: BigInt(0), credit: BigInt(11800) }] }]);
  const journal = await exportJournal(new Request("https://kontix.test/api/export/journal?period=2026-09"));
  expect(getJournal.mock.calls[0][0]).toMatchObject({ company: { id: "company-a" }, period: { id: "september" } });
  expect(journal.headers.get("content-disposition")).toBe('attachment; filename="export.file.journal-2026-09.csv"');
  expect((await journal.text()).split("\r\n").slice(1, 3)).toEqual([
    "05.09.2026,RK-2026-0001,Shitje,2610,Banka,118.00,0.00", "05.09.2026,RK-2026-0001,Shitje,7010,Shitja,0.00,118.00"]);

  getChart.mockResolvedValue({ hasMovements: false, balances: [] });
  const balance = await exportTrialBalance(new Request("https://kontix.test/api/export/trial-balance"));
  expect(getChart.mock.calls[0][0]).toMatchObject({ period: { id: "october" } });
  expect((await balance.text()).split("\r\n")[1]).toBe("books.total,,0.00,0.00,0.00,0.00");
});

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const sheetOf = async (response: Response) =>
  unzip(Buffer.from(await response.arrayBuffer())).get("xl/worksheets/sheet1.xml")!.data.toString("utf8");
const textCell = (reference: string, value: string) =>
  `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${value}</t></is></c>`;
const amountCell = (reference: string, value: string) => `<c r="${reference}" s="1"><v>${value}</v></c>`;

it("sends a VAT book as an Excel file with the CSV's columns and exact amounts", async () => {
  resolveBusinessPeriod.mockResolvedValue(ready(vi.fn(async () => Response.json([{ entry_date: "2026-10-05",
    document_no: "SH-2026-0001", partner_name: "Furra Çelësi", partner_nui: "081000001", partner_vat_number: null,
    c12: "1000.00", k1: "180.00", c30: "1180.00" }]))));
  const response = await GET(request("book=sales&format=xlsx"));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe(XLSX_TYPE);
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="export.file.sales-2026-10.xlsx"');
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const sheet = await sheetOf(response);
  expect(sheet).toContain(textCell("F1", "9"));
  expect(sheet).toContain(textCell("C2", "Furra Çelësi"));
  expect(sheet).toContain(textCell("D2", "081000001")); // the NUI keeps its leading zero
  expect(sheet).toContain(amountCell("W2", "1180.00")); // box 30
  expect(sheet).toContain(amountCell("F2", "0.00"));
});

it("sends the journal and the trial balance as Excel files", async () => {
  resolveBusinessPeriod.mockResolvedValue(ready(vi.fn()));
  getJournal.mockResolvedValue([{ entry_no: "RK-2026-0001", entry_date: "2026-10-05", description: "=Shitje",
    lines: [{ account: { code: "2610", name_sq: "Banka", name_en: "Bank" }, debit: BigInt(118000), credit: BigInt(0) }] }]);
  const journal = await sheetOf(await exportJournal(new Request("https://kontix.test/api/export/journal?format=xlsx")));
  expect(journal).toContain(textCell("C2", "'=Shitje")); // the formula guard of the CSV
  expect(journal).toContain(amountCell("F2", "1180.00"));

  getChart.mockResolvedValue({ hasMovements: true, balances: [{ code: "2610", nameSq: "Banka", nameEn: "Bank",
    type: "asset", opening: BigInt(0), debit: BigInt(118000), credit: BigInt(0), closing: BigInt(118000) }] });
  const balance = await sheetOf(await exportTrialBalance(new Request("https://kontix.test/api/export/trial-balance?format=xlsx")));
  expect(balance).toContain(textCell("A2", "2610"));
  expect(balance).toContain(amountCell("F2", "1180.00"));
});

it.each(["admin", "owner"])("exports the requested income statement and balance sheet for an %s", async (role) => {
  const account = (code: string, type: string, debit: number, credit: number) => ({ code, type, nameSq: `Llogaria ${code}`,
    nameEn: `Account ${code}`, opening: BigInt(0), debit: BigInt(debit), credit: BigInt(credit), closing: BigInt(debit - credit) });
  resolveBusinessPeriod.mockResolvedValue({ ...ready(vi.fn()), role });
  getChart.mockResolvedValue({ hasMovements: true, balances: [account("2610", "asset", 168000, 0),
    account("5100", "liability", 0, 18000), account("3100", "equity", 0, 40000), account("7010", "revenue", 0, 118000),
    account("6400", "expense", 8000, 0)] });

  const income = await exportIncomeStatement(new Request("https://kontix.test/api/export/income-statement?period=2026-09&format=xlsx"));
  expect(getChart.mock.lastCall![0]).toMatchObject({ company: { id: "company-a" }, period: { id: "september" } });
  expect(income.headers.get("content-disposition")).toBe('attachment; filename="export.file.incomeStatement-2026-09.xlsx"');
  const sheet = await sheetOf(income);
  expect(sheet).toContain(amountCell("C2", "1180.00"));
  expect(sheet).toContain(textCell("A6", "export.statement.profit"));
  expect(sheet).toContain(amountCell("C6", "1100.00"));

  const balance = await exportBalanceSheet(new Request("https://kontix.test/api/export/balance-sheet"));
  expect(balance.headers.get("content-disposition")).toBe('attachment; filename="export.file.balanceSheet-2026-10.csv"');
  expect((await balance.text()).split("\r\n").slice(1, -1)).toEqual([
    "2610,Llogaria 2610,1680.00", "export.statement.totalAssets,,1680.00",
    "5100,Llogaria 5100,180.00", "export.statement.totalLiabilities,,180.00",
    "3100,Llogaria 3100,400.00", "export.statement.currentProfit,,1100.00", "export.statement.totalEquity,,1500.00",
    "export.statement.totalLiabilitiesEquity,,1680.00", // equal to the assets
  ]);
  const balanceExcel = await exportBalanceSheet(new Request("https://kontix.test/api/export/balance-sheet?period=2026-09&format=xlsx"));
  expect(balanceExcel.headers.get("content-disposition")).toBe('attachment; filename="export.file.balanceSheet-2026-09.xlsx"');
  expect(await sheetOf(balanceExcel)).toContain(amountCell("C2", "1680.00"));
});
