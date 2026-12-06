import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { getPartnerBalances, outstanding, withUnattributed } from "./queries";

vi.mock("../ledger/queries", () => ({
  getPostingAccounts: async () => new Map([["receivables", "ar"], ["payables", "ap"]]),
}));

it("nets partial and full settlements using opposite directions for receivables and payables", async () => {
  const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
  const period = { id: "october", year: 2026, month: 10, status: "open" } as const;
  const line = (account_id: string, partner_id: string, debit: string, credit: string) =>
    ({ account_id, partner_id, debit, credit, partner: { name: partner_id } });
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: { fetch: async (url) => {
      const params = new URL(String(url)).searchParams;
      expect(params.get("company_id")).toBe("eq.company");
      expect(params.getAll("journal_entries.entry_date")).toEqual(["gte.2026-10-01", "lte.2026-10-31"]);
      return Response.json([
        line("ar", "partial", "1180.01", "0"),
        line("ar", "partial", "0", "300.00"),
        line("ar", "paid", "200.00", "0"),
        line("ar", "paid", "0", "200.00"),
        line("ap", "supplier", "0", "944.00"),
        line("ap", "supplier", "144.01", "0"),
      ]);
    } },
  });
  const context: PeriodContext = { status: "ready", db, company, role: "owner", period, periods: [period], memberships: [{ company, role: "owner" }] };
  const { receivables, payables } = await getPartnerBalances(context);
  expect(outstanding(receivables)).toEqual([{ partnerId: "partial", partnerName: "partial", amountOpen: BigInt("88001") }]);
  expect(outstanding(payables)).toEqual([{ partnerId: "supplier", partnerName: "supplier", amountOpen: BigInt("79999") }]);
});

it("includes opening balances and older invoices through the selected month", async () => {
  const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: false };
  const period = { id: "october", year: 2026, month: 10, status: "open" } as const;
  const periods = [
    { id: "november", year: 2026, month: 11, status: "open" } as const,
    period,
    { id: "july", year: 2026, month: 7, status: "sealed" } as const,
  ];
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const params = new URL(String(url)).searchParams;
    const [from, to] = params.getAll("journal_entries.entry_date");
    expect([from, to]).toEqual(["gte.2026-07-01", "lte.2026-10-31"]);
    expect(params.get("company_id")).toBe("eq.company");
    const line = (partner_id: string | null, debit: string) => ({
      account_id: "ar", partner_id, debit, credit: "0", partner: partner_id ? { name: partner_id } : null,
    });
    const lines = [
      { date: "2026-06-30", ...line("out-of-range", "100.00") },
      { date: "2026-07-01", ...line("opening", "14.02") },
      { date: "2026-07-01", ...line(null, "12.00") },
      { date: "2026-07-18", ...line("invoice", "118.00") },
      { date: "2026-10-31", ...line("invoice", "0"), credit: "40.00" },
      { date: "2026-11-01", ...line("invoice", "0"), credit: "78.00" },
    ];
    return Response.json(lines.filter(({ date }) => date >= from.slice(4) && date <= to.slice(4)));
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  const context: PeriodContext = { status: "ready", db, company, role: "owner", period, periods, memberships: [] };
  const { receivables, unattributed } = await getPartnerBalances(context);
  expect(outstanding(receivables)?.map(({ partnerId, amountOpen }) => [partnerId, amountOpen])).toEqual([
    ["invoice", BigInt(7800)], ["opening", BigInt(1402)],
  ]);
  expect(unattributed).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("adds up what is owed without a supplier, and shows it as one row after the suppliers (#214)", async () => {
  const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
  const period = { id: "october", year: 2026, month: 10, status: "open" } as const;
  const line = (account_id: string, partner_id: string | null, debit: string, credit: string) =>
    ({ account_id, partner_id, debit, credit, partner: partner_id ? { name: partner_id } : null });
  const db = createClient("https://test.kontix.invalid", "test-key", {
    global: { fetch: async () => Response.json([
      line("ap", "Libraria", "0", "118.00"),
      line("ap", null, "0", "54.00"),
      line("ap", null, "0", "20.00"),
      line("ap", null, "4.00", "0"),
      line("ar", null, "500.00", "0"),
    ]) },
  });
  const context: PeriodContext = { status: "ready", db, company, role: "owner", period, periods: [period], memberships: [] };
  const { payables, unattributed, unattributedPayables } = await getPartnerBalances(context);
  // 54.00 + 20.00 - 4.00 on the payables account; the customer line without a partner doesn't count here.
  expect(unattributedPayables).toBe(BigInt(7000));
  expect(unattributed).toBe(true);
  const rows = withUnattributed(outstanding(payables), unattributedPayables, "Pa furnitor");
  expect(rows).toEqual([
    { partnerId: "Libraria", partnerName: "Libraria", amountOpen: BigInt(11800) },
    { partnerId: "unattributed", partnerName: "Pa furnitor", amountOpen: BigInt(7000) },
  ]);
  // The list adds up to the 4010 balance: 118.00 + 70.00.
  expect(rows!.reduce((sum, row) => sum + row.amountOpen, BigInt(0))).toBe(BigInt(18800));
});

it("adds no row when nothing is owed without a supplier, and keeps an unreadable list unreadable", () => {
  const rows = [{ partnerId: "s", partnerName: "S", amountOpen: BigInt(100) }];
  expect(withUnattributed(rows, BigInt(0), "Pa furnitor")).toBe(rows);
  expect(withUnattributed(rows, BigInt(-500), "Pa furnitor")).toBe(rows);
  expect(withUnattributed(null, BigInt(500), "Pa furnitor")).toBeNull();
});
