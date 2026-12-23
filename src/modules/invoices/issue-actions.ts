"use server";

// "Lësho faturë" (#157, B11): saves a minimal sales invoice as the signed-in user and posts it with
// post_invoice (#155), which numbers it SH-YYYY-NNNN and posts receivable / revenue / VAT in one transaction.
// The open invoice then shows on Shitjet, where "Arkëto" (#194) collects it.
// Kept apart from #153's invoices/actions.ts, so the two don't conflict.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { fromCents, toCents } from "../../lib/money";
import { resolveCompany } from "../tenancy/queries";
import { fromDbError, isFinalRefusal, type LedgerErrorCode } from "../ledger/errors";
import { issueTotals, parseIssue, type IssueErrorCode } from "./issue";

export type IssueResult =
  | { ok: true; invoiceId: string; number: string; gross: string }
  | { ok: false; code: IssueErrorCode | LedgerErrorCode | "vat" };

type RateRow = { id: string; code: string; rate: string; valid_from: string; valid_to: string | null };

const PAGES = ["/invoices", "/sales", "/journal", "/business-summary", "/business-reports", "/month"];

export async function issueInvoice(input: unknown): Promise<IssueResult> {
  const parsed = parseIssue(input);
  if (!parsed.ok) return parsed;
  const inv = parsed.data;

  try {
    const context = await resolveCompany();
    if (context.status === "signedOut") return { ok: false, code: "signedOut" };
    if (context.status !== "ready" || context.company.id !== inv.companyId || context.role === "owner") return { ok: false, code: "KX006" };
    const db = context.db;

    const [customer, category, company, rateRows] = await Promise.all([
      db.from("partners").select("id").eq("company_id", inv.companyId).eq("id", inv.customerId).in("kind", ["customer", "both"]).maybeSingle(),
      db.from("categories").select("account_id").eq("company_id", inv.companyId).eq("id", inv.categoryId)
        .eq("direction", "out").eq("is_active", true).maybeSingle(),
      db.from("companies").select("vat_registered").eq("id", inv.companyId).maybeSingle(),
      db.from("vat_rates").select("id, code, rate::text, valid_from, valid_to"),
    ]);
    if (customer.error || category.error || company.error || rateRows.error) return { ok: false, code: "failed" };
    if (!customer.data) return { ok: false, code: "customer" };
    if (!category.data || !company.data) return { ok: false, code: "invalid" };
    const accountId = category.data.account_id as string;
    const vatRegistered = company.data.vat_registered as boolean;

    // The rate of each code valid on the issue date. Rates are configuration (AGENTS.md rule 6).
    const valid = new Map<string, { id: string; rate: bigint }>();
    for (const r of (rateRows.data as RateRow[]).sort((a, b) => (a.valid_from < b.valid_from ? -1 : 1))) {
      if (r.valid_from <= inv.issueDate && (r.valid_to === null || r.valid_to >= inv.issueDate)) valid.set(r.code, { id: r.id, rate: toCents(r.rate) });
    }
    // A company that isn't VAT-registered charges no VAT; a registered one needs a rate valid on the date.
    if (inv.lines.some((l) => (l.rateCode !== null) !== vatRegistered || (l.rateCode && !valid.has(l.rateCode)))) {
      return { ok: false, code: "vat" };
    }
    const totals = issueTotals(inv.lines, new Map([...valid].map(([code, v]) => [code, v.rate])));

    // The placeholder number is the request id: a retry after a failed post finds the same draft.
    const number = `draft-${inv.requestId}`;
    const header = { company_id: inv.companyId, kind: "sales", partner_id: inv.customerId, number, issue_date: inv.issueDate, due_date: inv.dueDate };
    const inserted = await db.from("invoices").insert(header).select("id").single();
    let invoiceId = inserted.data?.id as string | undefined;
    if (inserted.error) {
      if (inserted.error.code !== "23505") return { ok: false, code: fromDbError(inserted.error) };
      const found = await db.from("invoices").select("id").eq("company_id", inv.companyId).eq("kind", "sales")
        .eq("number", number).eq("status", "draft").maybeSingle();
      if (found.error || !found.data) return { ok: false, code: "failed" };
      invoiceId = found.data.id as string;
      const dated = await db.from("invoices").update({ partner_id: inv.customerId, issue_date: inv.issueDate, due_date: inv.dueDate }).eq("id", invoiceId);
      const cleared = await db.from("invoice_lines").delete().eq("invoice_id", invoiceId);
      if (dated.error || cleared.error) return { ok: false, code: fromDbError(dated.error ?? cleared.error) };
    }
    if (!invoiceId) return { ok: false, code: "failed" };

    // post_invoice recomputes the net and VAT of each line from quantity × price and the rate; they are saved for the draft.
    const lines = await db.from("invoice_lines").insert(inv.lines.map((line, i) => ({
      company_id: inv.companyId, invoice_id: invoiceId, line_no: i + 1, description: line.description,
      quantity: line.quantity, unit_price: line.price, vat_rate_id: line.rateCode ? valid.get(line.rateCode)!.id : null,
      account_id: accountId, net: fromCents(totals.lines[i].net), vat: fromCents(totals.lines[i].vat),
    })));
    if (lines.error) return { ok: false, code: fromDbError(lines.error) };

    const posted = await db.rpc("post_invoice", { p_invoice_id: invoiceId });
    if (posted.error) {
      const code = fromDbError(posted.error);
      // Refused for good (a sealed or a declared month): no draft invoice stays to block the month's close (#388).
      if (isFinalRefusal(code)) await db.from("invoices").delete().eq("id", invoiceId).eq("status", "draft");
      return { ok: false, code };
    }
    const saved = await db.from("invoices").select("number, gross_total::text").eq("id", invoiceId).single();
    if (saved.error || !saved.data) return { ok: false, code: "failed" };
    PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, invoiceId, number: saved.data.number as string, gross: saved.data.gross_total as string };
  } catch (error) {
    // Only the error's name reaches the log, never an amount or a name.
    console.error("issue invoice failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
