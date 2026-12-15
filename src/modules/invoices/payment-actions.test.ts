import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A real Supabase client over a scripted fetch, so the filters and the rpc arguments are the real ones.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const COMPANY = id(1);
const INVOICE = id(2);
const REQUEST = id(3);
const PARTNER = id(4);

type Call = { path: string; params: URLSearchParams; body: unknown };
let calls: Call[] = [];
let invoiceRows: unknown[] = [];
let readResponse: () => Response;
let rpcResponse: () => Response;
let status: "ready" | "signedOut" | "noCompany" = "ready";
let role: "admin" | "accountant" | "owner" = "admin";

const db = createClient("https://test.kontix.invalid", "test-key", {
  global: {
    fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(String(url));
      calls.push({ path: pathname, params: searchParams, body: init?.body ? JSON.parse(String(init.body)) : null });
      return pathname.endsWith("/rpc/record_payment") ? rpcResponse() : readResponse();
    },
  },
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../ledger/queries", () => ({ getPostingAccounts: async () => new Map() }));
vi.mock("../tenancy/queries", () => ({
  resolveCompany: async () => status === "ready" ? { status, db, role, company: { id: COMPANY } } : { status },
}));

const { recordPayment } = await import("./payment-actions");
const { revalidatePath } = await import("next/cache");

const openRow = (over: Record<string, unknown> = {}) => ({
  invoice_id: INVOICE, partner_id: PARTNER, number: "SH-2026-0001", issue_date: "2026-11-10", due_date: "2026-11-30",
  gross_total: "118.00", amount_paid: "18.00", amount_open: "100.00", ...over,
});
const input = (over: Record<string, unknown> = {}) => ({
  companyId: COMPANY, invoiceId: INVOICE, requestId: REQUEST, amount: "40", paidOn: "2026-11-29", method: "cash", ...over,
});
const refused = (message: string) => () => Response.json({ message, code: "P0001" }, { status: 400 });
const rpcCalls = () => calls.filter((call) => call.path.endsWith("/rpc/record_payment"));

beforeEach(() => {
  calls = [];
  invoiceRows = [openRow()];
  readResponse = () => Response.json(invoiceRows);
  rpcResponse = () => Response.json(id(9));
  status = "ready";
  role = "admin";
  vi.mocked(revalidatePath).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("recordPayment", () => {
  it("calls record_payment with the amount as text, after finding the invoice in this company", async () => {
    expect(await recordPayment(input())).toEqual({ ok: true });
    expect(calls[0].path).toBe("/rest/v1/invoice_open_amounts");
    expect(calls[0].params.get("company_id")).toBe(`eq.${COMPANY}`);
    expect(calls[0].params.get("invoice_id")).toBe(`eq.${INVOICE}`);
    expect(calls[0].params.get("kind")).toBe("eq.sales");
    expect(rpcCalls().map((call) => call.body)).toEqual([
      { p_invoice_id: INVOICE, p_amount: "40.00", p_paid_on: "2026-11-29", p_method: "cash", p_request_id: REQUEST },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/sales");
    expect(revalidatePath).toHaveBeenCalledWith(`/sales/${PARTNER}`);
    expect(revalidatePath).toHaveBeenCalledWith("/journal");
  });

  it("refuses bad input before it asks the database anything", async () => {
    expect(await recordPayment(input({ amount: "0" }))).toEqual({ ok: false, code: "amount" });
    expect(calls).toEqual([]);
  });

  it("refuses a signed-out user, a user with no company and the owner role", async () => {
    status = "signedOut";
    expect(await recordPayment(input())).toEqual({ ok: false, code: "signedOut" });
    status = "noCompany";
    expect(await recordPayment(input())).toEqual({ ok: false, code: "KX006" });
    status = "ready";
    role = "owner";
    expect(await recordPayment(input())).toEqual({ ok: false, code: "KX006" });
    expect(calls).toEqual([]);
  });

  it("refuses when the open company is not the one on the screen", async () => {
    expect(await recordPayment(input({ companyId: id(8) }))).toEqual({ ok: false, code: "companyChanged" });
    expect(calls).toEqual([]);
  });

  it("never pays an invoice that is not a posted sales invoice of this company", async () => {
    invoiceRows = [];
    expect(await recordPayment(input())).toEqual({ ok: false, code: "notOpen" });
    expect(rpcCalls()).toEqual([]);
  });

  it("says the invoice is already paid when another tab paid it in full (F20)", async () => {
    invoiceRows = [openRow({ amount_paid: "118.00", amount_open: "0.00" })];
    rpcResponse = refused("KX007");
    expect(await recordPayment(input())).toEqual({ ok: false, code: "alreadyPaid" });
  });

  it("reads the invoice again after KX007, so a payment from another tab in between is still 'already paid'", async () => {
    let reads = 0;
    readResponse = () => Response.json([reads++ === 0 ? openRow() : openRow({ amount_paid: "118.00", amount_open: "0.00" })]);
    rpcResponse = refused("KX007");
    expect(await recordPayment(input())).toEqual({ ok: false, code: "alreadyPaid" });
    expect(reads).toBe(2);
  });

  it("says the invoice is no longer open when it was cancelled before the database refused", async () => {
    let reads = 0;
    readResponse = () => Response.json(reads++ === 0 ? [openRow()] : []);
    rpcResponse = refused("KX007");
    expect(await recordPayment(input())).toEqual({ ok: false, code: "notOpen" });
  });

  it("explains why the database refused the amount", async () => {
    rpcResponse = refused("KX007");
    expect(await recordPayment(input({ amount: "100.01" }))).toEqual({ ok: false, code: "tooMuch" });
    expect(await recordPayment(input({ paidOn: "2026-11-09" }))).toEqual({ ok: false, code: "beforeIssue" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("still asks the database for a fully paid invoice, so a repeated request is KX010", async () => {
    invoiceRows = [openRow({ amount_paid: "118.00", amount_open: "0.00" })];
    rpcResponse = refused("KX010");
    expect(await recordPayment(input())).toEqual({ ok: false, code: "KX010" });
    // The payment is in the books, so the screen must show it.
    expect(revalidatePath).toHaveBeenCalledWith("/sales");
  });

  it("passes on a closed month and hides any other database text", async () => {
    rpcResponse = refused("KX004");
    expect(await recordPayment(input())).toEqual({ ok: false, code: "KX004" });
    rpcResponse = refused("relation does not exist");
    expect(await recordPayment(input())).toEqual({ ok: false, code: "failed" });
  });

  it("answers 'failed' when the invoice cannot be read, and pays nothing", async () => {
    readResponse = () => Response.json({ message: "permission denied", code: "42501" }, { status: 403 });
    expect(await recordPayment(input())).toEqual({ ok: false, code: "failed" });
    expect(rpcCalls()).toEqual([]);
  });
});
