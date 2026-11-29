import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

const resolveBusinessPeriod = vi.fn();
const getJournal = vi.fn();
const getChart = vi.fn();
vi.mock("../periods/queries", () => ({ resolveBusinessPeriod: () => resolveBusinessPeriod() }));
vi.mock("../ledger/queries", () => ({ getJournal: (context: unknown) => getJournal(context), getChart: (context: unknown) => getChart(context) }));
vi.mock("../../components/business/i18n", () => ({ serverT: async () => ({ lang: "sq", t: (key: string) => key }) }));

const { exportVatBook: GET, exportJournal, exportTrialBalance } = await import("./routes");

const october = { id: "october", year: 2026, month: 10, status: "open" } as const;
const september = { id: "september", year: 2026, month: 9, status: "sealed" } as const;
const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };

function ready(fetch: typeof globalThis.fetch, vatRegistered = true) {
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  return { status: "ready", db, company: { ...company, vat_registered: vatRegistered }, role: "admin",
    memberships: [], period: october, periods: [october, september] };
}

const request = (query: string) => new Request(`https://kontix.test/api/export/vat-books?${query}`);
beforeEach(() => resolveBusinessPeriod.mockReset());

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
