import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { periodEnd } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import { settleVat } from "../vat/return";

type OpenRow = {
  invoice_id: string; partner_id: string; kind: "sales" | "purchase"; number: string; issue_date: string;
  due_date: string | null; gross_total: string; amount_open: string; amount_paid: string;
};

type InvoiceRow = Pick<OpenRow, "kind" | "number" | "issue_date" | "due_date" | "partner_id" | "gross_total">
  & { id: string; status: "posted" | "draft"; net_total: string; vat_total: string };

export async function getOwnerInvoices({ db, company, period }: PeriodContext, list: "open" | "throughPeriod") {
  const [invoices, partners, totals] = await Promise.all([
    readRows<OpenRow>((from, to) => {
      // The view includes only posted invoices with no reversal and reflects payments as of today.
      const query = db.from("invoice_open_amounts")
        .select("invoice_id,partner_id,kind,number,issue_date,due_date,gross_total::text,amount_open::text,amount_paid::text")
        .eq("company_id", company.id).in("kind", ["sales", "purchase"]);
      if (list === "open") query.gt("amount_open", 0).order("due_date", { nullsFirst: false });
      else query.lte("issue_date", periodEnd(period)).order("issue_date", { ascending: false });
      return query.order("invoice_id").range(from, to).overrideTypes<OpenRow[], { merge: false }>();
    }),
    readRows<{ id: string; name: string }>((from, to) => db.from("partners")
      .select("id,name").eq("company_id", company.id).order("id").range(from, to)),
    list === "throughPeriod" ? readRows<InvoiceRow>((from, to) => db.from("invoices")
      .select("id,kind,status,partner_id,number,issue_date,due_date,gross_total::text,net_total::text,vat_total::text")
      .eq("company_id", company.id).lte("issue_date", periodEnd(period))
      .order("issue_date", { ascending: false }).order("id").range(from, to)) : [],
  ]);
  const names = new Map(partners.map(({ id, name }) => [id, name]));
  const byInvoice = new Map(totals.map((row) => [row.id, row]));
  const drafts = totals.filter((row) => row.status === "draft").map((row) => ({
    ...row, invoice_id: row.id, draft: true as const,
  }));
  const rows = [...invoices.map((row) => ({ ...row, draft: false as const })), ...drafts].map((row) => {
    const partnerName = names.get(row.partner_id);
    if (partnerName === undefined) throw new Error("Invoice without a partner");
    const details = {
      id: row.invoice_id, kind: row.kind, number: row.number,
      partnerName, issueDate: row.issue_date, dueDate: row.due_date,
    };
    if (row.draft) {
      return { ...details, draft: true as const, grossTotal: null, amountOpen: null, amountPaid: BigInt(0), netTotal: null, vatTotal: null };
    }
    const tax = byInvoice.get(row.invoice_id);
    if (list === "throughPeriod" && !tax) throw new Error("Missing invoice tax totals");
    return {
      ...details, draft: false as const,
      grossTotal: toCents(row.gross_total), amountOpen: toCents(row.amount_open), amountPaid: toCents(row.amount_paid),
      netTotal: tax ? toCents(tax.net_total) : null, vatTotal: tax ? toCents(tax.vat_total) : null,
    };
  });
  if (list === "open") return rows;
  return [
    ...rows.filter((row) => !row.draft && row.amountOpen > BigInt(0)),
    ...rows.filter((row) => row.draft || row.amountOpen <= BigInt(0)),
  ];
}

export type OwnerInvoice = Awaited<ReturnType<typeof getOwnerInvoices>>[number];

/** The month's declared return: its EDI number, what was paid and the credit that went on (#384). null: not declared. */
export async function getOwnerVatReturn({ db, company, period }: PeriodContext) {
  const { data, error } = await db.from("vat_returns").select("edi_ref,vat_due::text,credit_before::text")
    .eq("company_id", company.id).eq("period_id", period.id)
    .maybeSingle().overrideTypes<{ edi_ref: string; vat_due: string; credit_before: string }, { merge: false }>();
  if (error) throw error;
  return data ? { ref: data.edi_ref, ...settleVat(toCents(data.vat_due), toCents(data.credit_before)) } : null;
}
