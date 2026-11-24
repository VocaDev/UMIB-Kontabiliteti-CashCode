import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { getPartnerBalances, outstanding } from "./queries";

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
      expect(params.get("journal_entries.entry_date")).toBe("lte.2026-10-31");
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
