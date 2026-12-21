import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { getInvoices, getSalesInvoices, getVatDue } from "./queries";

const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
const period = { id: "october", year: 2026, month: 10, status: "open" } as const;

it("takes the month's VAT from vat_return_preview: what is paid after last month's credit, never the result alone (#384)", async () => {
  const preview = {
    period_id: "october", sales: { c30: "72.00" }, purchases: { c67: "18.00" }, sales_vat: "72.00", purchase_vat: "18.00", vat_due: "54.00",
    credit_before: "36.00", to_pay: "18.00", credit_left: "0.00", credit_waits_for: null, problems: [],
  };
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(new URL(String(url)).pathname).toBe("/rest/v1/rpc/vat_return_preview");
    expect(JSON.parse(String(init?.body))).toEqual({ p_period_id: "october" });
    return Response.json(preview);
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  const context: PeriodContext = { status: "ready", db, company, role: "owner", period, periods: [period], memberships: [{ company, role: "owner" }] };
  expect(await getVatDue(context)).toEqual({
    amount: BigInt(1800), result: BigInt(5400), creditBefore: BigInt(3600), creditLeft: BigInt(0), waitsFor: null, dueDate: "2026-11-20",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await getVatDue({ ...context, company: { ...company, vat_registered: false } })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("lists this company's sales invoices with their open amounts, read as text", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const { pathname, searchParams: params } = new URL(String(url));
    expect(params.get("company_id")).toBe("eq.company");
    if (pathname.endsWith("/partners")) return Response.json([{ id: "p1", name: "Hotel Bjeshka" }]);
    // The posted invoices, to find the reversed ones the view leaves out: here there are none.
    if (pathname.endsWith("/invoices")) return Response.json([{ id: "i1", number: "SH-2026-0001", issue_date: "2026-11-10",
      due_date: null, gross_total: "1180.01", partner_id: "p1", entry_id: "e1" }]);
    expect(pathname.endsWith("/invoice_open_amounts")).toBe(true);
    expect(params.get("kind")).toBe("eq.sales");
    expect(params.get("order")).toBe("issue_date.desc,number.desc,invoice_id.asc");
    for (const column of ["gross_total::text", "amount_paid::text", "amount_open::text"]) {
      expect(params.get("select")).toContain(column);
    }
    return Response.json([{ invoice_id: "i1", partner_id: "p1", number: "SH-2026-0001", issue_date: "2026-11-10",
      due_date: null, gross_total: "1180.01", amount_paid: "300.00", amount_open: "880.01" }]);
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  expect(await getSalesInvoices({ db, company, role: "owner" })).toEqual([{
    id: "i1", number: "SH-2026-0001", issueDate: "2026-11-10", dueDate: null, partnerId: "p1", partnerName: "Hotel Bjeshka",
    grossTotal: BigInt(118001), amountPaid: BigInt(30000), amountOpen: BigInt(88001), reversal: null,
  }]);
  expect(fetch.mock.calls.some(([url]) => String(url).includes("/journal_entries"))).toBe(false);
});

it("keeps a reversed sales invoice in the list with its Storno and nothing open (F6, #326)", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const { pathname, searchParams: params } = new URL(String(url));
    expect(params.get("company_id")).toBe("eq.company");
    if (pathname.endsWith("/partners")) return Response.json([{ id: "p1", name: "Hotel Bjeshka" }]);
    if (pathname.endsWith("/invoices")) {
      expect(params.get("status")).toBe("eq.posted");
      expect(params.get("kind")).toBe("eq.sales");
      return Response.json([
        { id: "i1", number: "SH-2026-0001", issue_date: "2026-11-10", due_date: null, gross_total: "100.00", partner_id: "p1", entry_id: "e1" },
        { id: "i2", number: "SH-2026-0002", issue_date: "2026-11-12", due_date: "2026-11-30", gross_total: "59.00", partner_id: "p1", entry_id: "e2" },
      ]);
    }
    if (pathname.endsWith("/journal_entries")) {
      // Only the invoice the view left out is looked up.
      expect(params.get("reversal_of")).toBe("in.(e2)");
      return Response.json([{ id: "s2", entry_no: "RK-2026-0009", entry_date: "2026-11-20", reversal_of: "e2" }]);
    }
    return Response.json([{ invoice_id: "i1", partner_id: "p1", number: "SH-2026-0001", issue_date: "2026-11-10",
      due_date: null, gross_total: "100.00", amount_paid: "0.00", amount_open: "100.00" }]);
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  const rows = await getSalesInvoices({ db, company, role: "owner" });
  expect(rows.map((row) => row.number)).toEqual(["SH-2026-0002", "SH-2026-0001"]);
  expect(rows[0]).toMatchObject({ amountOpen: BigInt(0), grossTotal: BigInt(5900),
    reversal: { id: "s2", entryNo: "RK-2026-0009", entryDate: "2026-11-20" } });
  expect(rows[1].reversal).toBeNull();
});

it("gives each purchase invoice the Storno that reversed its entry, or null (B86)", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const { pathname, searchParams: params } = new URL(String(url));
    expect(params.get("company_id")).toBe("eq.company");
    if (pathname.endsWith("/journal_entries")) {
      expect(params.get("reversal_of")).toBe("in.(e1,e2)");
      return Response.json([{ id: "s2", entry_no: "RK-2026-0015", entry_date: "2026-12-03", reversal_of: "e2" }]);
    }
    expect(params.get("select")).toContain("entry_id");
    const row = (id: string, entry: string) => ({ id, number: `F-${id}`, issue_date: "2026-10-05", due_date: null,
      gross_total: "118.00", partner_id: "p1", entry_id: entry, partner: { name: "Metro", nui: null } });
    return Response.json([row("1", "e1"), row("2", "e2")]);
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  const context: PeriodContext = { status: "ready", db, company, role: "owner", period, periods: [period], memberships: [{ company, role: "owner" }] };
  const invoices = await getInvoices(context, "purchase");
  expect(invoices.map((i) => i.reversal)).toEqual([null, { id: "s2", entryNo: "RK-2026-0015", entryDate: "2026-12-03" }]);
});
