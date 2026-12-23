import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { getSmallBook, getSmallQuarter, getTaxStatus } from "./queries";

const c = BigInt;
const id = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id } } }) }, rpc }) }));
const { declareQuarter } = await import("./actions");

const seen: { table: string; body: Record<string, string>; params: URLSearchParams }[] = [];
const income = (products: string) => [{ source: "products", amount: products }, { source: "services", amount: "20.00" }, { source: "other", amount: "0.00" }, { source: "debts", amount: "0.00" }];
const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (url, init) => {
  const u = new URL(String(url));
  const table = u.pathname.split("/").pop()!;
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  seen.push({ table, body, params: u.searchParams });
  const rows: Record<string, unknown> = {
    companies: { legal_form: "individual", tax_regime: "small" },
    received_income: income(body.p_from === "2026-01-01" ? "900.00" : "100.00"),
    small_business_rates: { trade_rate: "3.000", service_rate: "9.000", rent_rate: "10.000", rent_deduction: "10.000", minimum: "37.50",
      company_limit: "30000.00", individual_limit: "50000.00", pension_minimum_rate: "30.000", pension_divisor: 3 },
    payroll_rates: [{ amount: "500.00" }],
    standing_quarter_returns: [{ year: 2026, quarter: 4, legal_form: "individual", received: "120.00", trade: "100.00", services: "20.00", rent: "0.00", tax: "37.50", pension: "150.00", entry_id: null }],
    small_sales_book: [{ entry_date: "2026-11-02", document_no: "SH-1", partner_name: null, partner_nui: null, a: "120.00" }],
  };
  return Response.json(rows[table]);
} } });
const context = { db, company: { id, vat_registered: false }, period: { id: "p", year: 2026, month: 11, status: "open" } } as unknown as PeriodContext;
beforeEach(() => { seen.length = 0; rpc.mockReset(); });

it("reads the quarter of the chosen month, the year so far, the rates and what was declared", async () => {
  expect(await getTaxStatus(context)).toEqual({ legalForm: "individual", small: true });
  const quarter = await getSmallQuarter(context, "individual");
  expect(quarter).toMatchObject({ year: 2026, quarter: 4, first: "2026-10-01", last: "2026-12-31", limit: c(5000000), yearIncome: c(92000) });
  expect(quarter.income).toEqual({ products: c(10000), services: c(2000), other: c(0), debts: c(0) });
  expect(quarter.rates).toEqual({ trade: c(300), services: c(900), rent: c(1000), rentDeduction: c(1000), minimum: c(3750), pensionDivisor: c(3), pensionMinimum: c(3000), minimumWage: c(50000) });
  expect(quarter.declared).toMatchObject({ received: c(12000), tax: c(3750), pension: c(15000), entryId: null });
  // The rates of the quarter's last day, not of today.
  expect(seen.find(({ table }) => table === "small_business_rates")?.params.get("valid_from")).toBe("lte.2026-12-31");
});

it("asks a book for the whole quarter", async () => {
  expect(await getSmallBook(context, "sales")).toHaveLength(1);
  expect(seen[0].body).toEqual({ p_company_id: id, p_from: "2026-10-01", p_to: "2026-12-31" });
  // The API refuses to sort a function's rows by a column that isn't asked for.
  const asked = seen[0].params.get("select")!.split(",").map((column) => column.split("::")[0]);
  for (const sort of seen[0].params.get("order")!.split(",")) expect(asked).toContain(sort.split(".")[0]);
});

it("declares with the answers, and passes on a refusal", async () => {
  const input = { companyId: id, year: 2026, quarter: 3, activities: { products: "trade" } };
  rpc.mockResolvedValueOnce({ data: id, error: null }).mockResolvedValueOnce({ data: null, error: { message: "KX010" } });
  expect(await declareQuarter(input)).toEqual({ ok: true, data: null });
  expect(rpc).toHaveBeenCalledWith("declare_quarter", { p_company_id: id, p_year: 2026, p_quarter: 3, p_activities: { products: "trade" } });
  expect(await declareQuarter(input)).toEqual({ ok: false, code: "KX010" });
  expect(await declareQuarter({ ...input, quarter: 0 })).toEqual({ ok: false, code: "invalid" });
});
