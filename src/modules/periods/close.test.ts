import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { getMonthClose } from "./close";

const company = { id: "company-a", name: "Furra A", nui: null, color: null, vat_registered: true };
const open = { id: "october", year: 2026, month: 10, status: "open" } as const;
const sealed = { ...open, status: "sealed" } as const;
const checklist = { period_id: "october", year: 2026, month: 10, status: "open", earlier_open: 0, open_drafts: 2,
  draft_invoices: 0, debit: "1180.00", credit: "1180.00", trial_balance_ok: true, chain_ok: true,
  vat_required: true, vat_filed: false, bank_ok: false,
  bank_issues: [{ bank_account_id: "b1", bank_name: "ProCredit", statement_balance: "1118.00", books_balance: "950.00",
    unreconciled: "118.00", difference: "50.00" }],
  payroll_required: true, payroll_posted: true, depreciation_required: true, depreciation_posted: false, ready: false };

const client = (fetch: typeof globalThis.fetch) => createClient("https://test.kontix.invalid", "test-key", { global: { fetch } });

it("reads the checklist of an open month from period_checklist", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const target = new URL(String(url));
    // The statements that started by the month's end, as period_checklist compares them.
    if (target.pathname === "/rest/v1/bank_statements") {
      expect(target.searchParams.get("company_id")).toBe("eq.company-a");
      expect(target.searchParams.get("or")).toBe("(from_date.lte.2026-10-31,and(from_date.is.null,to_date.lte.2026-10-31))");
      return Response.json([{ id: "s1" }]);
    }
    // The lines nothing explains yet, up to the month's end.
    if (target.pathname === "/rest/v1/bank_lines") {
      expect([...target.searchParams]).toEqual([["select", "id"], ["company_id", "eq.company-a"], ["booking_date", "lte.2026-10-31"], ["status", "neq.reconciled"]]);
      return new Response(null, { headers: { "content-range": "*/5" } });
    }
    expect(target.pathname).toBe("/rest/v1/rpc/period_checklist");
    expect(JSON.parse(String(init?.body))).toEqual({ p_period_id: "october" });
    return Response.json(checklist);
  });
  expect(await getMonthClose({ db: client(fetch), company, period: open })).toEqual({ status: "open",
    checklist: { earlierOpen: 0, openDrafts: 2, draftInvoices: 0, debit: "1180.00", credit: "1180.00",
      trialBalanceOk: true, chainOk: true, vatRequired: true, vatFiled: false,
      bankOk: false, bankIssues: [{ bankName: "ProCredit", difference: "50.00" }], bankCompared: true, bankOpenLines: 5,
      payrollRequired: true, payrollPosted: true, depreciationRequired: true, depreciationPosted: false, ready: false } });
});

it("asks for no payroll and no depreciation when the database doesn't send them yet", async () => {
  const before = { ...checklist, payroll_required: undefined, payroll_posted: undefined, depreciation_required: undefined, depreciation_posted: undefined };
  expect(await getMonthClose({ db: client(vi.fn(async () => Response.json(before))), company, period: open })).toMatchObject({
    checklist: { payrollRequired: false, payrollPosted: false, depreciationRequired: false, depreciationPosted: false, ready: false } });
});

it("refuses an answer that doesn't have the contract's shape, so the screen never says ready by mistake", async () => {
  for (const bad of [null, [], { ...checklist, ready: "true" }, { ...checklist, open_drafts: undefined }, { ...checklist, debit: 1180 },
    { ...checklist, vat_filed: undefined }, { ...checklist, bank_ok: "false" }, { ...checklist, bank_issues: undefined },
    { ...checklist, bank_issues: [{ bank_name: "ProCredit" }] }, { ...checklist, bank_issues: [null] },
    { ...checklist, payroll_required: "true" }, { ...checklist, depreciation_posted: null }]) {
    await expect(getMonthClose({ db: client(vi.fn(async () => Response.json(bad))), company, period: open })).rejects.toThrow();
  }
});

it("reads when, why and the hash of a sealed month, only of the open company", async () => {
  const fetch = vi.fn(async (url: RequestInfo | URL) => {
    const target = new URL(String(url));
    expect(target.pathname).toBe("/rest/v1/periods");
    expect(target.searchParams.get("company_id")).toBe("eq.company-a");
    expect(target.searchParams.get("id")).toBe("eq.october");
    return Response.json({ sealed_at: "2026-11-29T10:00:00+00:00", seal_reason: "U dorëzua", month_hash: "a".repeat(64) });
  });
  expect(await getMonthClose({ db: client(fetch), company, period: sealed })).toEqual({ status: "sealed",
    sealedAt: "2026-11-29T10:00:00+00:00", reason: "U dorëzua", monthHash: "a".repeat(64) });
});

it("passes a database error on", async () => {
  const fetch = vi.fn(async () => Response.json({ code: "P0001", message: "KX006" }, { status: 400 }));
  await expect(getMonthClose({ db: client(fetch), company, period: open })).rejects.toMatchObject({ message: "KX006" });
});
