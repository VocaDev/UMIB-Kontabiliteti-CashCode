// "Ndrysho" (#214): what the form starts from when a person corrects a draft the AI wrote. Pure functions
// and one read as the signed-in user. Saving is change-actions.ts, through the ledger's savePlainDraft.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { fromCents, toCents } from "../../lib/money";
import { getPlainFormData, getPostingAccounts } from "../ledger/queries";
import type { PaidBy } from "../ledger/schema";
import type { CompanyContext } from "../tenancy/queries";

/** entry_drafts.unbalanced_reason of a Z report: its totals are read, but the AI writes no lines for it. */
export const Z_REPORT = "z_report_not_supported";

/**
 * Why the AI left no lines, when the plain form can fix it: the amounts weren't read, or don't add up.
 * Any other reason (a Z report, a credit note…) isn't a purchase typed as one total, so it isn't offered.
 */
const FIXABLE = ["amounts_missing", "totals_mismatch", "unknown_vat_rate"];

/**
 * The different rates the AI read, e.g. ["18", "8"], in the VAT summary (ai_fields.fields.totals_by_rate) and on
 * the bill's lines (ai_fields.fields.line_items) together: many bills have no summary. "18", "18.00" and 18 are
 * one rate. 0 is a rate; a line that shows none (null) isn't.
 */
export function readRates(...lists: unknown[]): string[] {
  const rates = lists.flatMap((list) => (Array.isArray(list) ? list : []))
    .map((t) => (t && typeof t === "object" ? String((t as { vat_rate?: unknown }).vat_rate ?? "").trim() : ""))
    .map((rate) => (/^\d+(\.\d+)?$/.test(rate) ? String(Number(rate)) : rate));
  return [...new Set(rates.filter(Boolean))];
}

/**
 * The plain form has one category and one VAT rate. A bill with two rates would lose one of them.
 * The rates are counted on the draft's lines and on what the AI read: a bill whose totals didn't match has no
 * draft lines, but its VAT summary or its printed lines still show two rates.
 */
export function isChangeable(unbalancedReason: string | null | undefined, vatCodes: (string | null)[], totalsByRate?: unknown, lineItems?: unknown): boolean {
  if (unbalancedReason && !FIXABLE.includes(unbalancedReason)) return false;
  return new Set(vatCodes.filter((c) => c !== null)).size <= 1 && readRates(totalsByRate, lineItems).length <= 1;
}

export type DraftToChange = {
  id: string;
  supplier: string;
  entryDate: string;
  /** The bill's total with VAT, or null when the AI didn't read it. */
  amount: string | null;
  categoryId: string;
  vatCodeId: string | null;
  paidBy: PaidBy | null;
};

type Row = {
  id: string;
  description: string;
  entry_date: string;
  category_id: string | null;
  unbalanced_reason: string | null;
  ai_fields: { fields?: { supplier_name?: unknown; total_gross?: unknown; totals_by_rate?: unknown; line_items?: unknown } } | null;
  partner: { name: string } | null;
  lines: { account_id: string; debit: string; credit: string; vat_code_id: string | null }[];
};

/** The total the AI read on the page, when it is a plain amount above zero. */
function readTotal(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{1,16}(\.\d{1,2})?$/.test(value)) return null;
  const cents = toCents(value);
  return cents > BigInt(0) ? fromCents(cents) : null;
}

export function toDraftToChange(row: Row, accounts: ReadonlyMap<string, string>): DraftToChange | null {
  const read = row.ai_fields?.fields;
  if (!isChangeable(row.unbalanced_reason, row.lines.map((l) => l.vat_code_id), read?.totals_by_rate, read?.line_items)) return null;
  // The side that was paid, or is owed: cash, bank or the suppliers' account.
  const settled = row.lines.find((l) => toCents(l.credit) > BigInt(0))?.account_id;
  const purposes: [string, PaidBy][] = [["cash", "cash"], ["bank", "bank"], ["payables", "unpaid"]];
  const name = row.ai_fields?.fields?.supplier_name;
  return {
    id: row.id,
    supplier: row.partner?.name ?? (typeof name === "string" && name.trim() ? name.trim() : row.description),
    entryDate: row.entry_date,
    amount: row.lines.length ? fromCents(row.lines.reduce((sum, l) => sum + toCents(l.debit), BigInt(0))) : readTotal(row.ai_fields?.fields?.total_gross),
    categoryId: row.category_id ?? "",
    vatCodeId: row.lines.find((l) => l.vat_code_id)?.vat_code_id ?? null,
    paidBy: (settled && purposes.find(([purpose]) => accounts.get(purpose) === settled)?.[1]) || null,
  };
}

/** The draft and the form's lists, or null: not a draft of this company that waits, or not one the form can fix. */
export async function getDraftToChange(context: CompanyContext, draftId: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(draftId)) return null;
  const { data, error } = await context.db.from("entry_drafts")
    .select("id,description,entry_date,category_id,unbalanced_reason,ai_fields,partner:partners(name)," +
      "lines:entry_draft_lines(account_id,debit::text,credit::text,vat_code_id)")
    .eq("company_id", context.company.id).eq("id", draftId).eq("source", "ai").eq("status", "draft").maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [form, accounts] = await Promise.all([getPlainFormData(context, ["in"]), getPostingAccounts(context)]);
  const draft = toDraftToChange(data as unknown as Row, accounts);
  return draft && { draft, form };
}
