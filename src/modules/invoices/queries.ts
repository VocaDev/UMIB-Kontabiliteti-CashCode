import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { getPostingAccounts } from "../ledger/queries";
import { periodEnd, periodStart, vatDeadline } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import type { CompanyContext } from "../tenancy/queries";

type InvoiceKind = "sales" | "purchase";
const ZERO = BigInt(0);
type InvoiceRow = { id: string; number: string; issue_date: string; due_date: string | null; gross_total: string; partner_id: string;
  entry_id: string; partner: { name: string; nui: string | null } };

export async function getInvoices({ db, company, period }: PeriodContext, kind: InvoiceKind, partnerId?: string) {
  const query = db.from("invoices")
    .select("id,number,issue_date,due_date,gross_total::text,partner_id,entry_id,partner:partners!inner(name,nui)")
    .eq("company_id", company.id).eq("status", "posted").eq("kind", kind)
    .lte("issue_date", periodEnd(period)).order("issue_date", { ascending: false }).order("id");
  if (partnerId) query.eq("partner_id", partnerId);
  else query.gte("issue_date", periodStart(period));

  const rows = await readRows<InvoiceRow>((from, to) => query.range(from, to).overrideTypes<InvoiceRow[], { merge: false }>());
  const reversals = await getReversals(db, company.id, rows.map((row) => row.entry_id));
  return rows.map((row) => ({
    id: row.id, number: row.number, issueDate: row.issue_date, dueDate: row.due_date,
    grossTotal: toCents(row.gross_total), partnerId: row.partner_id, partnerName: row.partner.name, nui: row.partner.nui,
    // B86: an invoice whose entry was reversed with Storno is cancelled; the list says so and links the Storno.
    reversal: reversals.get(row.entry_id) ?? null,
  }));
}

/** The Storno entry that cancelled an invoice. */
export type Reversal = { id: string; entryNo: string; entryDate: string };

/** The Storno entries of the given entries, by the entry they reverse. An entry is reversed at most once. */
async function getReversals(db: PeriodContext["db"], companyId: string, entryIds: string[]) {
  const found = new Map<string, Reversal>();
  // In chunks, so the list of ids stays short in the URL.
  for (let i = 0; i < entryIds.length; i += 100) {
    const { data, error } = await db.from("journal_entries").select("id,entry_no,entry_date,reversal_of")
      .eq("company_id", companyId).in("reversal_of", entryIds.slice(i, i + 100))
      .overrideTypes<{ id: string; entry_no: string; entry_date: string; reversal_of: string }[], { merge: false }>();
    if (error) throw error;
    for (const r of data ?? []) found.set(r.reversal_of, { id: r.id, entryNo: r.entry_no, entryDate: r.entry_date });
  }
  return found;
}

export type PostedInvoice = Awaited<ReturnType<typeof getInvoices>>[number];

type OpenRow = { invoice_id: string; partner_id: string; number: string; issue_date: string; due_date: string | null;
  gross_total: string; amount_paid: string; amount_open: string };
const OPEN_COLUMNS = "invoice_id,partner_id,number,issue_date,due_date,gross_total::text,amount_paid::text,amount_open::text";

// invoice_open_amounts (#168) lists posted invoices that weren't reversed, with what is paid and open today.
const openSales = ({ db, company }: CompanyContext) =>
  db.from("invoice_open_amounts").select(OPEN_COLUMNS).eq("company_id", company.id).eq("kind", "sales");

const fromOpenRow = (row: OpenRow) => ({
  id: row.invoice_id, number: row.number, issueDate: row.issue_date, dueDate: row.due_date, partnerId: row.partner_id,
  grossTotal: toCents(row.gross_total), amountPaid: toCents(row.amount_paid), amountOpen: toCents(row.amount_open),
});

type PostedSalesRow = { id: string; number: string; issue_date: string; due_date: string | null; gross_total: string;
  partner_id: string; entry_id: string };

/**
 * Every sales invoice of the company, newest first. Not limited to a month: an old one can still be open.
 * F6 (#326): a reversed invoice stays in the list with its Storno, and has nothing open to collect.
 */
export async function getSalesInvoices(context: CompanyContext) {
  const { db, company } = context;
  const [rows, posted, partners] = await Promise.all([
    readRows<OpenRow>((from, to) => openSales(context)
      .order("issue_date", { ascending: false }).order("number", { ascending: false }).order("invoice_id")
      .range(from, to).overrideTypes<OpenRow[], { merge: false }>()),
    // The view leaves out reversed invoices; the posted ones it doesn't list are those.
    readRows<PostedSalesRow>((from, to) => db.from("invoices")
      .select("id,number,issue_date,due_date,gross_total::text,partner_id,entry_id")
      .eq("company_id", company.id).eq("status", "posted").eq("kind", "sales")
      .order("id").range(from, to).overrideTypes<PostedSalesRow[], { merge: false }>()),
    readRows<{ id: string; name: string }>((from, to) => db.from("partners")
      .select("id,name").eq("company_id", company.id).order("id").range(from, to)),
  ]);
  const listed = new Set(rows.map((row) => row.invoice_id));
  const cancelled = posted.filter((row) => !listed.has(row.id));
  const reversals = await getReversals(db, company.id, cancelled.map((row) => row.entry_id));
  const names = new Map(partners.map((partner) => [partner.id, partner.name]));
  const nameOf = (partnerId: string) => {
    const partnerName = names.get(partnerId);
    if (partnerName === undefined) throw new Error("Invoice without a partner");
    return partnerName;
  };
  const open = rows.map((row) => ({ ...fromOpenRow(row), partnerName: nameOf(row.partner_id), reversal: null as Reversal | null }));
  const reversed = cancelled.flatMap((row) => {
    const reversal = reversals.get(row.entry_id);
    // Not in the view and not reversed can't happen; if it ever does, the row isn't guessed at.
    if (!reversal) return [];
    return [{
      id: row.id, number: row.number, issueDate: row.issue_date, dueDate: row.due_date, partnerId: row.partner_id,
      partnerName: nameOf(row.partner_id), grossTotal: toCents(row.gross_total), amountPaid: ZERO, amountOpen: ZERO, reversal,
    }];
  });
  // Newest first, then the higher number, as the view's own order.
  return [...open, ...reversed].sort((a, b) =>
    b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number) || a.id.localeCompare(b.id));
}

export type SalesInvoice = Awaited<ReturnType<typeof getSalesInvoices>>[number];

/** One sales invoice of the open company, or null for a draft, a reversed one or another company's. */
export async function getSalesInvoice(context: CompanyContext, invoiceId: string) {
  const { data, error } = await openSales(context).eq("invoice_id", invoiceId).maybeSingle()
    .overrideTypes<OpenRow, { merge: false }>();
  if (error) throw error;
  return data ? fromOpenRow(data) : null;
}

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
