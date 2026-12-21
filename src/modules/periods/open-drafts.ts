// The drafts that block the seal of an open month (#388), as period_checklist counts them: entry drafts and draft
// invoices dated in the month. Muaji and Periudhat list them, so a leftover one can be seen and removed.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import { sumCents } from "../../lib/money";
import { periodEnd, periodStart } from "./calendar";
import type { MonthClose } from "./close";
import type { PeriodContext } from "./queries";

export type OpenDraft = {
  id: string;
  /** "ai": it waits for an answer on Dokumentet or Për miratim. The others are leftovers of a form. */
  kind: "ai" | "entry" | "sales" | "purchase";
  date: string;
  /** The draft's description, or the invoice's partner and number. */
  text: string;
  /** null: no amounts were saved, or the AI couldn't read them. */
  amount: bigint | null;
};

type DraftRow = { id: string; source: string; entry_date: string; description: string; lines: { debit: string }[] };
type InvoiceRow = { id: string; kind: "sales" | "purchase"; issue_date: string; number: string; partner: { name: string } | null; lines: { net: string; vat: string }[] };

const total = (amounts: string[]) => (amounts.length ? sumCents(amounts) : null);

/** Reads them only when the month's checklist counts some. */
export async function getOpenDrafts({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">, close: MonthClose): Promise<OpenDraft[]> {
  if (close.status !== "open" || !(close.checklist.openDrafts || close.checklist.draftInvoices)) return [];
  const [from, to] = [periodStart(period), periodEnd(period)];
  const [drafts, invoices] = await Promise.all([
    readRows<DraftRow>((first, last) => db.from("entry_drafts")
      .select("id,source,entry_date,description,lines:entry_draft_lines(debit::text)")
      .eq("company_id", company.id).eq("status", "draft").gte("entry_date", from).lte("entry_date", to)
      .order("entry_date").order("id").range(first, last).overrideTypes<DraftRow[], { merge: false }>()),
    readRows<InvoiceRow>((first, last) => db.from("invoices")
      .select("id,kind,issue_date,number,partner:partners(name),lines:invoice_lines(net::text,vat::text)")
      .eq("company_id", company.id).eq("status", "draft").gte("issue_date", from).lte("issue_date", to)
      .order("issue_date").order("id").range(first, last).overrideTypes<InvoiceRow[], { merge: false }>()),
  ]);
  return [
    ...drafts.map((d): OpenDraft => ({ id: d.id, kind: d.source === "ai" ? "ai" : "entry", date: d.entry_date, text: d.description,
      amount: total(d.lines.map(({ debit }) => debit)) })),
    ...invoices.map((i): OpenDraft => ({ id: i.id, kind: i.kind, date: i.issue_date,
      // A sale gets its number only when it is posted; the draft's is an internal one.
      text: [i.partner?.name, i.kind === "purchase" && i.number].filter(Boolean).join(" · "),
      amount: total(i.lines.flatMap(({ net, vat }) => [net, vat])) })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}
