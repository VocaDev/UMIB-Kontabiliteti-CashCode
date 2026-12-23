"use server";

// "Arkëto" and "Paguaj" on what is owed without an invoice (#219): a customer's debt from before Kontix, and the
// wages, wage tax and pension of a posted payroll. The five steps of notes/architecture.md, section 5; the database
// functions check the role, the amount against what is owed now, and the request id.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import type { BalancePayResult } from "./actions";
import { parseBalancePayment } from "./bills-schema";
import { fromDbError } from "./errors";

const PAYROLL_KINDS = ["wages", "wage_tax", "pension", "rent_tax", "income_tax", "foreign_suppliers"];
const PAGES = ["/business-summary", "/sales", "/expenses", "/salaries", "/journal", "/business-bank", "/business-reports"];

async function settle(fn: "collect_customer_balance" | "pay_payroll_balance", input: unknown, target: Record<string, unknown>): Promise<BalancePayResult> {
  const parsed = parseBalancePayment(input);
  if (!parsed.ok) return { ok: false, code: parsed.code };
  const pay = parsed.data;
  try {
    const supabase = await createClient();
    const { data: session } = await supabase.auth.getUser();
    if (!session.user) return { ok: false, code: "signedOut" };
    const { data, error } = await supabase.rpc(fn, {
      p_company_id: pay.companyId, ...target, p_amount: pay.amount, p_paid_on: pay.paidOn, p_method: pay.method, p_request_id: pay.requestId,
    });
    if (error) {
      const code = fromDbError(error);
      // The amount and the date were checked above, so KX007 means less is owed now than the screen showed.
      return { ok: false, code: code === "KX007" ? "notOpen" : code };
    }
    if (typeof data !== "string") return { ok: false, code: "failed" };
    PAGES.forEach((page) => revalidatePath(page));
    return { ok: true, data: { entryId: data } };
  } catch (error) {
    // Only the error's name reaches the log, never an amount or a name.
    console.error("debt action failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}

/** Collects what a customer owes beyond its open invoices; partnerId null is the balance with no customer. */
export async function collectCustomerBalance(input: unknown): Promise<BalancePayResult> {
  const parsed = parseBalancePayment(input);
  return settle("collect_customer_balance", input, { p_partner_id: parsed.ok ? parsed.data.partnerId : null });
}

/** Pays the net wages, the wage tax or the pension contributions of a posted payroll, the tax held back from rent or the profit tax (#392). */
export async function payPayrollBalance(input: unknown): Promise<BalancePayResult> {
  const kind = typeof input === "object" && input !== null && "kind" in input ? input.kind : null;
  if (typeof kind !== "string" || !PAYROLL_KINDS.includes(kind)) return { ok: false, code: "invalid" };
  return settle("pay_payroll_balance", { ...input as object, partnerId: null }, { p_kind: kind });
}
