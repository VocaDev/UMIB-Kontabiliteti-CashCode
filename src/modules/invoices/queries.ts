import { toCents } from "@/lib/money";
import { readRows } from "@/lib/supabase/read";
import { getPostingAccounts } from "@/modules/ledger/queries";
import { periodEnd, periodStart, vatDeadline } from "@/modules/periods/calendar";
import type { PeriodContext } from "@/modules/periods/queries";

type InvoiceKind = "sales" | "purchase";
type InvoiceRow = { id: string; number: string; issue_date: string; due_date: string | null; gross_total: string; partner_id: string;
  partner: { name: string; nui: string | null } };

export async function getInvoices({ db, company, period }: PeriodContext, kind: InvoiceKind, partnerId?: string) {
  const query = db.from("invoices")
    .select("id,number,issue_date,due_date,gross_total::text,partner_id,partner:partners!inner(name,nui)")
    .eq("company_id", company.id).eq("status", "posted").eq("kind", kind)
    .lte("issue_date", periodEnd(period)).order("issue_date", { ascending: false }).order("id");
  if (partnerId) query.eq("partner_id", partnerId);
  else query.gte("issue_date", periodStart(period));

  const rows = await readRows<InvoiceRow>((from, to) => query.range(from, to).overrideTypes<InvoiceRow[], { merge: false }>());
  return rows.map((row) => ({
    id: row.id, number: row.number, issueDate: row.issue_date, dueDate: row.due_date,
    grossTotal: toCents(row.gross_total), partnerId: row.partner_id, partnerName: row.partner.name, nui: row.partner.nui,
  }));
}

export type PostedInvoice = Awaited<ReturnType<typeof getInvoices>>[number];

type TaxLine = { debit: string; credit: string; account_id: string; vat_codes: { kind: string; code: string } };

export async function getVatDue(context: PeriodContext) {
  const { db, company, period } = context;
  if (!company.vat_registered) return null;
  const [lines, posting] = await Promise.all([
    readRows<TaxLine>((from, to) => db.from("journal_lines")
      .select("account_id,debit::text,credit::text,vat_codes!inner(kind,code),journal_entries!inner(period_id)")
      .eq("company_id", company.id).eq("journal_entries.period_id", period.id).eq("vat_role", "tax")
      .order("id").range(from, to).overrideTypes<TaxLine[], { merge: false }>()),
    getPostingAccounts(context),
  ]);
  let amount = BigInt(0);
  for (const line of lines) {
    const { code, kind } = line.vat_codes;
    if (code === "in_no_credit") continue;
    if (kind === "output" || kind === "input" || kind === "import" ||
        (kind === "reverse_charge" && (line.account_id === posting.get("vat_output") || line.account_id === posting.get("vat_input")))) {
      amount += toCents(line.credit) - toCents(line.debit);
    }
  }
  return { amount, dueDate: vatDeadline(period) };
}
