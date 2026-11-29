import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { periodEnd } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";

type OpenRow = {
  invoice_id: string; partner_id: string; kind: "sales" | "purchase"; number: string; issue_date: string;
  due_date: string | null; gross_total: string; amount_open: string; amount_paid: string;
};

export async function getOwnerInvoices({ db, company, period }: PeriodContext, list: "open" | "throughPeriod") {
  const [invoices, partners] = await Promise.all([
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
  ]);
  const names = new Map(partners.map(({ id, name }) => [id, name]));
  const rows = invoices.map((row) => {
    const partnerName = names.get(row.partner_id);
    if (partnerName === undefined) throw new Error("Invoice without a partner");
    return {
      id: row.invoice_id, kind: row.kind, number: row.number, partnerName, issueDate: row.issue_date, dueDate: row.due_date,
      grossTotal: toCents(row.gross_total), amountOpen: toCents(row.amount_open), amountPaid: toCents(row.amount_paid),
    };
  });
  if (list === "open") return rows;
  return [...rows.filter((row) => row.amountOpen > BigInt(0)), ...rows.filter((row) => row.amountOpen <= BigInt(0))];
}

export type OwnerInvoice = Awaited<ReturnType<typeof getOwnerInvoices>>[number];
