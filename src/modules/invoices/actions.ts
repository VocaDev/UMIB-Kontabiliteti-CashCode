"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { BUSINESS_PERIOD_COOKIE } from "../../components/shell/preferences";
import { fromCents } from "../../lib/money";
import { fromDbError, type LedgerErrorCode } from "../ledger/errors";
import { resolveCompany, type CompanyContext } from "../tenancy/queries";
import { invoiceRates, readSalesInvoice, salesAccounts, salesCustomers } from "./form-data";
import { fitsInvoiceTotals, invoiceDate, invoiceTotals, isInvoiceId, lineAmounts, parseInvoice } from "./schema";

type Result = { ok: true; invoiceId: string } | { ok: false; code: LedgerErrorCode |
  "customer" | "dueDate" | "lines" | "companyChanged" | "dateChanged" | "postingUnavailable" | "vatChanged" };

async function asInvoiceWriter(companyId: string, work: (context: CompanyContext) => Promise<Result>): Promise<Result> {
  try {
    const context = await resolveCompany();
    if (context.status !== "ready") return { ok: false, code: context.status === "signedOut" ? "signedOut" : "KX006" };
    if (context.company.id !== companyId) return { ok: false, code: "companyChanged" };
    if (context.role === "owner") return { ok: false, code: "KX006" };
    return await work(context);
  } catch (error) {
    console.error("Invoice action failed", error instanceof Error ? error.name : "database");
    return { ok: false, code: "failed" };
  }
}

export async function saveInvoice(input: unknown): Promise<Result> {
  const parsed = parseInvoice(input);
  if (!parsed.ok) return parsed;
  const invoice = parsed.data;
  return asInvoiceWriter(invoice.companyId, async (context) => {
    const { db, company } = context;
    if (invoice.issueDate !== invoiceDate()) return { ok: false, code: "dateChanged" };
    const [customer, account, rates] = await Promise.all([
      salesCustomers(context).eq("id", invoice.customerId).maybeSingle(),
      salesAccounts(context).eq("id", invoice.accountId).maybeSingle(),
      invoiceRates(context, invoice.issueDate),
    ]);
    if (customer.error || account.error) return { ok: false, code: "failed" };
    if (!customer.data) return { ok: false, code: "customer" };
    if (!account.data) return { ok: false, code: "invalid" };
    const accountId = account.data.id;
    const rateById = new Map(rates.map((row) => [row.id, row.rate]));
    if (company.vat_registered && invoice.lines.some((line) => !rateById.has(line.rateId))) {
      return { ok: false, code: "vat" };
    }
    const amounts = invoice.lines.map((line) => lineAmounts(line, rateById.get(line.rateId) ?? null));
    if (!fitsInvoiceTotals(invoiceTotals(amounts))) return { ok: false, code: "lines" };

    // The current schema grants draft inserts only for user-entered header columns. The
    // unique placeholder coalesces retries, and a single insert saves the entire set of lines.
    const number = `draft-${invoice.requestId}`;
    const lookup = () => db.from("invoices").select("id,partner_id,issue_date,due_date,invoice_lines(line_no)")
      .eq("company_id", company.id).eq("kind", "sales").eq("number", number).eq("status", "draft").maybeSingle();
    const { error: headerError } = await db.from("invoices").insert({
      company_id: company.id, kind: "sales", partner_id: invoice.customerId, number,
      issue_date: invoice.issueDate, due_date: invoice.dueDate,
    });
    if (headerError && headerError.code !== "23505") return { ok: false, code: fromDbError(headerError) };
    const { data: header, error: readError } = await lookup();
    if (readError || !header) return { ok: false, code: "failed" };
    if (header.invoice_lines.length) return { ok: true, invoiceId: header.id };
    if (header.partner_id !== invoice.customerId || header.issue_date !== invoice.issueDate || header.due_date !== invoice.dueDate) {
      return { ok: false, code: "invalid" };
    }

    const { error: lineError } = await db.from("invoice_lines").insert(invoice.lines.map((line, index) => ({
      company_id: company.id, invoice_id: header.id, line_no: index + 1, account_id: accountId,
      description: line.description, quantity: line.quantity, unit_price: line.unitPrice,
      vat_rate_id: rateById.has(line.rateId) ? line.rateId : null,
      net: fromCents(amounts[index].net), vat: fromCents(amounts[index].vat),
    })));
    if (lineError) {
      const { data: saved } = await lookup();
      if (!saved?.invoice_lines.length) return { ok: false, code: fromDbError(lineError) };
    }
    return { ok: true, invoiceId: header.id };
  });
}

export async function postInvoice(companyId: unknown, invoiceId: unknown): Promise<Result> {
  if (!isInvoiceId(companyId) || !isInvoiceId(invoiceId)) return { ok: false, code: "invalid" };
  return asInvoiceWriter(companyId, async (context) => {
    const invoice = await readSalesInvoice(context, invoiceId);
    if (!invoice) return { ok: false, code: "invalid" };
    if (invoice.status === "draft") {
      if (invoice.partner.kind === "supplier") return { ok: false, code: "customer" };
      if (!invoice.invoice_lines.length) return { ok: false, code: "lines" };
      if (invoice.invoice_lines.some((line) => Boolean(line.vat_rate_id) !== context.company.vat_registered)) {
        return { ok: false, code: "vatChanged" };
      }
      // #119 owns numbering, ledger posting and the invoice status transition in one transaction.
      const { error } = await context.db.rpc("post_invoice", { p_invoice_id: invoice.id });
      if (error) {
        if (error.code === "PGRST202" || error.code === "42883") return { ok: false, code: "postingUnavailable" };
        // Another request may have completed this exact invoice while this one waited.
        if ((await readSalesInvoice(context, invoiceId))?.status !== "posted") {
          return { ok: false, code: fromDbError(error) };
        }
      }
    }
    (await cookies()).set(BUSINESS_PERIOD_COOKIE, invoice.issue_date.slice(0, 7), { path: "/", sameSite: "lax" });
    for (const path of ["/sales", "/sales/new", `/sales/${invoice.partner_id}`, "/business-summary",
      "/journal", "/business-reports", "/month", "/reports", "/invoices", "/vat"]) revalidatePath(path);
    return { ok: true, invoiceId };
  });
}
