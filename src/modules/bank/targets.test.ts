import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { getMatchTargets } from "./targets";

// React's cache() needs a server request; here each call simply runs.
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T>(fn: T) => fn }));

const calls: URL[] = [];
const rows: Record<string, unknown[]> = {
  invoice_open_amounts: [
    { invoice_id: "i1", kind: "sales", partner_id: "p1", number: "SH-2026-0001", issue_date: "2026-11-01", amount_open: "118.00" },
    { invoice_id: "i2", kind: "purchase", partner_id: "p2", number: "K-777", issue_date: "2026-10-01", amount_open: "59.00" }],
  partners: [{ id: "p1", name: "Liria" }, { id: "p2", name: "KESCO" }],
  supplier_unbilled_balances: [{ partner_id: "p2", amount: "30.00" }, { partner_id: "p3", amount: "545.00" }],
  posting_accounts: [{ purpose: "payables", account_id: "a4010" }, { purpose: "receivables", account_id: "a2410" }, { purpose: "bank", account_id: "a2610" }],
  journal_lines: [
    { entry_id: "e1", partner_id: "p2", credit: "30.00", journal_entries: { entry_no: "RK-1", entry_date: "2026-10-02", description: "KESCO U-9" } },
    { entry_id: "e2", partner_id: "p2", credit: "30.00", journal_entries: { entry_no: "RK-2", entry_date: "2026-10-03", description: "Storno" } },
    { entry_id: "e3", partner_id: "p2", credit: "31.00", journal_entries: { entry_no: "RK-3", entry_date: "2026-10-04", description: "Më shumë se borxhi" } },
    { entry_id: "e4", partner_id: null, credit: "5.00", journal_entries: { entry_no: "RK-4", entry_date: "2026-10-04", description: "E paguar" } },
    { entry_id: "e5", partner_id: "p3", credit: "590.00", journal_entries: { entry_no: "RK-5", entry_date: "2026-10-02", description: "Qiraja Q-10" } }],
  journal_entries: [{ reversal_of: "e2" }, { reversal_of: "t0" }],
  // The rent e5: 45.00 held back of 590.00; its first answer was reversed.
  rent_tax_decisions: [{ entry_id: "e5", tax_entry_id: "t0", tax: "44.00" }, { entry_id: "e5", tax_entry_id: "t1", tax: "45.00" }],
  accounts: [
    { id: "a2410", code: "2410", name_sq: "Klientët", name_en: "Customers", type: "asset" }, { id: "a2610", code: "2610", name_sq: "Banka", name_en: "Bank", type: "asset" },
    { id: "a2420", code: "2420", name_sq: "Klientët e huaj", name_en: "Customers abroad", type: "asset" },
    { id: "a4010", code: "4010", name_sq: "Furnitorët", name_en: "Suppliers", type: "liability" }, { id: "a6810", code: "6810", name_sq: "Shpenzime bankare", name_en: null, type: "expense" },
    { id: "a4110", code: "4110", name_sq: "Pagat e pagueshme", name_en: "Wages payable", type: "liability" }, { id: "a4410", code: "4410", name_sq: "Tatimi në fitim", name_en: "Income tax", type: "liability" }],
  account_balances: [{ account_id: "a4110", debit: "0.00", credit: "900.00" }, { account_id: "a4110", debit: "101.50", credit: "0.00" },
    { account_id: "a4410", debit: "20.00", credit: "20.00" }, { account_id: "a2420", debit: "800.00", credit: "0.00" }],
};
const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async (url) => {
  const target = new URL(String(url));
  calls.push(target);
  return Response.json(rows[target.pathname.split("/").pop()!] ?? []);
} } });

it("lists the open invoices, the approved bills still owed without an invoice row, and the accounts, of one company", async () => {
  const context = { db, company: { id: "company-a" }, role: "accountant" } as unknown as Parameters<typeof getMatchTargets>[0];
  const { open, accounts } = await getMatchTargets(context, "en");
  expect(open).toEqual([
    { kind: "sales", id: "i1", label: "SH-2026-0001 · Liria", date: "2026-11-01", amountOpen: "118.00" },
    { kind: "purchase", id: "i2", label: "K-777 · KESCO", date: "2026-10-01", amountOpen: "59.00" },
    { kind: "bill", id: "e1", label: "KESCO U-9", date: "2026-10-02", amountOpen: "30.00" },
    // The landlord is owed the bill less the tax held back.
    { kind: "bill", id: "e5", label: "Qiraja Q-10", date: "2026-10-02", amountOpen: "545.00" },
  ]);
  // Receivables and payables need a partner, so a line is never written straight to them.
  expect(accounts.map((account) => `${account.code} ${account.name}`)).toEqual(["2610 Bank", "2420 Customers abroad", "6810 Shpenzime bankare", "4110 Wages payable", "4410 Income tax"]);
  // The wages still owed, over both months; the tax that is paid is owed nothing.
  expect(accounts.map((account) => account.owed)).toEqual([undefined, undefined, undefined, "798.50", undefined]);
  expect(accounts.map((account) => account.due)).toEqual([undefined, "800.00", undefined, undefined, undefined]);
  const reads = calls.filter((call) => !call.pathname.includes("/rpc/"));
  expect(reads.length).toBeGreaterThan(5);
  for (const read of reads) expect(read.searchParams.get("company_id")).toBe("eq.company-a");
});
