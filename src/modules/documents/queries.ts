// Reads for the Dokumentet page, as the signed-in user, for the company of resolveCompany().
import { fromCents, toCents } from "../../lib/money";
import { getPostingAccounts, type PostingPurpose } from "../ledger/queries";
import type { PaidBy } from "../ledger";
import type { CompanyContext } from "../tenancy/queries";
import { store } from "./store";
import type { DocumentsPage, DraftPrefill } from "./types";

export async function getDocumentsPage({ company, role }: Pick<CompanyContext, "company" | "role">): Promise<DocumentsPage> {
  const [documents, questions] = await Promise.all([store.listDocuments(company.id), store.listQuestions(company.id)]);
  // post_draft is for admins and accountants; an owner sees the questions but not "Po".
  return { documents, questions, canPost: role === "admin" || role === "accountant" };
}

type PrefillRow = {
  id: string;
  category_id: string | null;
  partner_id: string | null;
  entry_date: string;
  document_id: string | null;
  category: { direction: "in" | "out" } | null;
  lines: { account_id: string; debit: string; credit: string; vat_code_id: string | null }[];
};

/**
 * What "Ndrysho" opens the plain form with, read back from the draft's lines: the total (VAT
 * included), its VAT code, and how it was paid (the cash, bank, payables or receivables line).
 * A draft without a category is a purchase until the owner picks one.
 */
export function toPrefill(d: PrefillRow, posting: Map<PostingPurpose, string>): { direction: "in" | "out"; initial: DraftPrefill } {
  const direction = d.category?.direction ?? "in";
  const total = d.lines.reduce((sum, l) => sum + toCents(l.debit), BigInt(0));
  // A purchase is paid on the credit side; a sale comes in on the debit side.
  const side = (l: PrefillRow["lines"][number]) => toCents(direction === "in" ? l.credit : l.debit) > BigInt(0);
  const account = d.lines.find((l) => !l.vat_code_id && side(l))?.account_id;
  const paidBy: PaidBy | null =
    account === posting.get("cash") ? "cash"
    : account === posting.get("bank") ? "bank"
    : account && account === posting.get(direction === "in" ? "payables" : "receivables") ? "unpaid"
    : null;
  return {
    direction,
    initial: {
      draftId: d.id,
      categoryId: d.category_id ?? "",
      partnerId: d.partner_id,
      amount: d.lines.length ? fromCents(total) : null,
      vatCodeId: d.lines.find((l) => l.vat_code_id)?.vat_code_id ?? null,
      entryDate: d.entry_date,
      paidBy: account ? paidBy : null,
      documentId: d.document_id,
    },
  };
}

/** The open draft "Ndrysho" changes, or null when the company has no such draft (it was posted, or isn't the company's). */
export async function getDraftPrefill(context: CompanyContext, draftId: string) {
  const { data, error } = await context.db
    .from("entry_drafts")
    .select("id,category_id,partner_id,entry_date,document_id,category:categories(direction),lines:entry_draft_lines(account_id,debit::text,credit::text,vat_code_id)")
    .eq("company_id", context.company.id)
    .eq("id", draftId)
    .eq("status", "draft")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return toPrefill(data as unknown as PrefillRow, await getPostingAccounts(context));
}
