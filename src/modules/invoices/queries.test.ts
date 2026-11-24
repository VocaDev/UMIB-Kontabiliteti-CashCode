import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";
import { getVatDue } from "./queries";

vi.mock("../ledger/queries", () => ({
  getPostingAccounts: async () => new Map([["vat_input", "input"], ["vat_output", "output"]]),
}));

const company = { id: "company", name: "Company", nui: null, color: null, vat_registered: true };
const period = { id: "october", year: 2026, month: 10, status: "open" } as const;

function tax(kind: string, code: string, debit: string, credit: string, account_id = kind) {
  return { debit, credit, account_id, vat_codes: { kind, code } };
}

it("selects only this company's tagged period VAT and nets credits and reversals in cents", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const params = new URL(String(url)).searchParams;
    expect(params.get("company_id")).toBe("eq.company");
    expect(params.get("journal_entries.period_id")).toBe("eq.october");
    expect(params.get("vat_role")).toBe("eq.tax");
    expect(params.get("select")).toContain("debit::text,credit::text");
    return Response.json([
      tax("output", "out_18", "0.00", "360.00"),
      tax("input", "in_18", "144.00", "0.00"),
      tax("output", "out_18", "18.01", "0.00"),
      tax("input", "in_no_credit", "7.00", "0.00"),
      tax("reverse_charge", "reverse", "0.00", "1.80", "output"),
      tax("reverse_charge", "reverse", "1.80", "0.00", "input"),
    ]);
  });
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });
  const context: PeriodContext = { status: "ready", db, company, role: "owner", period, periods: [period], memberships: [{ company, role: "owner" }] };
  expect(await getVatDue(context)).toEqual({ amount: BigInt("19799"), dueDate: "2026-11-20" });
  expect(fetch).toHaveBeenCalledTimes(1);
});
