import { beforeEach, expect, it, vi } from "vitest";
import { COMPANY, PARTNER, uid } from "./test-data";

const rpc = vi.fn();
let user: { id: string } | null;
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) }, rpc }),
}));
const { collectCustomerBalance, payPayrollBalance } = await import("./debt-actions");

const ENTRY = uid(71);
const pay = { companyId: COMPANY, amount: "400.00", method: "bank", paidOn: "2026-12-21", requestId: uid(75) };
const args = { p_company_id: COMPANY, p_amount: "400.00", p_paid_on: "2026-12-21", p_method: "bank", p_request_id: pay.requestId };

beforeEach(() => {
  user = { id: "user-1" };
  rpc.mockReset().mockResolvedValue({ data: ENTRY, error: null });
});

it("collects a customer's debt, or the balance with no customer, through collect_customer_balance (#219)", async () => {
  expect(await collectCustomerBalance({ ...pay, partnerId: PARTNER })).toEqual({ ok: true, data: { entryId: ENTRY } });
  expect(await collectCustomerBalance({ ...pay, partnerId: null })).toEqual({ ok: true, data: { entryId: ENTRY } });
  expect(rpc.mock.calls).toEqual([
    ["collect_customer_balance", { ...args, p_partner_id: PARTNER }], ["collect_customer_balance", { ...args, p_partner_id: null }],
  ]);
});

it("pays wages, wage tax and pension through pay_payroll_balance", async () => {
  for (const kind of ["wages", "wage_tax", "pension", "rent_tax", "income_tax", "foreign_suppliers"]) {
    expect(await payPayrollBalance({ ...pay, kind })).toEqual({ ok: true, data: { entryId: ENTRY } });
    expect(rpc).toHaveBeenLastCalledWith("pay_payroll_balance", { ...args, p_kind: kind });
  }
});

it("refuses bad input before the database", async () => {
  expect(await collectCustomerBalance({ ...pay })).toEqual({ ok: false, code: "invalid" });
  expect(await collectCustomerBalance({ ...pay, partnerId: null, amount: "0" })).toEqual({ ok: false, code: "KX007" });
  expect(await payPayrollBalance({ ...pay, kind: "rent" })).toEqual({ ok: false, code: "invalid" });
  expect(await payPayrollBalance({ ...pay, kind: "wages", paidOn: "2026-13-01" })).toEqual({ ok: false, code: "invalid" });
  expect(await payPayrollBalance(null)).toEqual({ ok: false, code: "invalid" });
  expect(rpc).not.toHaveBeenCalled();
});

it("reads KX007 as notOpen, passes on the other codes, and asks a signed-out user to sign in", async () => {
  for (const code of ["KX007", "KX010", "KX004", "KX006"]) {
    rpc.mockResolvedValueOnce({ data: null, error: { message: code } });
    expect(await payPayrollBalance({ ...pay, kind: "wages" })).toEqual({ ok: false, code: code === "KX007" ? "notOpen" : code });
  }
  user = null;
  expect(await collectCustomerBalance({ ...pay, partnerId: null })).toEqual({ ok: false, code: "signedOut" });
});
