"use server";

// "Arkëto" (#156): records a customer's payment through record_payment (#168), as the signed-in user.
// Nothing here writes the ledger: the database function posts the entry and the payment in one transaction.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { fromDbError } from "../ledger/errors";
import { resolveCompany } from "../tenancy/queries";
import { explainRefusal, parsePayment, type PaymentResult } from "./payment";
import { getSalesInvoice } from "./queries";

// The pages that show the books or the open amounts.
const PAGES = ["/invoices", "/sales", "/journal", "/chart-of-accounts", "/business-summary", "/business-bank", "/business-reports", "/month"];

export async function recordPayment(input: unknown): Promise<PaymentResult> {
  const parsed = parsePayment(input);
  if (!parsed.ok) return parsed;
  const payment = parsed.data;

  try {
    const context = await resolveCompany();
    if (context.status !== "ready") return { ok: false, code: context.status === "signedOut" ? "signedOut" : "KX006" };
    // Another tab may have switched the company since the list was drawn.
    if (context.company.id !== payment.companyId) return { ok: false, code: "companyChanged" };
    if (context.role === "owner") return { ok: false, code: "KX006" };

    // record_payment checks the role in the invoice's own company, so this keeps the payment in the open one.
    const invoice = await getSalesInvoice(context, payment.invoiceId);
    if (!invoice) return { ok: false, code: "notOpen" };

    const { error } = await context.db.rpc("record_payment", {
      p_invoice_id: payment.invoiceId, p_amount: payment.amount, p_paid_on: payment.paidOn,
      p_method: payment.method, p_request_id: payment.requestId,
    });
    const dbCode = error && fromDbError(error);
    // KX007: read the invoice again, as another tab may have paid or cancelled it since the read above.
    const now = dbCode === "KX007" ? await getSalesInvoice(context, payment.invoiceId) : invoice;
    const code = dbCode && (now ? explainRefusal(dbCode, payment, now) : "notOpen");
    // KX010: this request is in the books already, so the screen is out of date.
    if (!code || code === "KX010") for (const path of [...PAGES, `/sales/${invoice.partnerId}`]) revalidatePath(path);
    return code ? { ok: false, code } : { ok: true };
  } catch (error) {
    // Only the error's name reaches the log, never an amount.
    console.error("payment action failed", error instanceof Error ? error.name : "database");
    return { ok: false, code: "failed" };
  }
}
