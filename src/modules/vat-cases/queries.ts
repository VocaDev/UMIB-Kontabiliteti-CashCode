// The reads of the VAT special cases (#217). Every read runs as the signed-in user, so RLS returns only the
// user's companies.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import type { createClient } from "../../lib/supabase/server";
import type { CaseKind } from "./cases";

type Db = Awaited<ReturnType<typeof createClient>>;

export type CaseAccountType = "asset" | "liability" | "expense" | "revenue";
/** An account a case may use. The VAT accounts are left out: the database puts the VAT on them itself. */
export type CaseAccount = { id: string; code: string; nameSq: string; nameEn: string; type: CaseAccountType };

/** A posted case of the month, with its entry. */
export type VatCaseRow = {
  entryId: string; entryNo: string; entryDate: string; kind: CaseKind;
  documentNo: string; partnerName: string; base: string; vat: string;
};

export async function getCaseAccounts(db: Db, companyId: string): Promise<CaseAccount[]> {
  const [accounts, vat] = await Promise.all([
    db.from("accounts").select("id, code, name_sq, name_en, type").eq("company_id", companyId)
      .in("type", ["asset", "liability", "expense", "revenue"]).eq("is_postable", true).eq("is_active", true).order("code"),
    db.from("posting_accounts").select("account_id").eq("company_id", companyId).in("purpose", ["vat_input", "vat_output"]),
  ]);
  if (accounts.error) throw new Error(`accounts failed (${accounts.error.code ?? "unknown"})`);
  if (vat.error) throw new Error(`posting_accounts failed (${vat.error.code ?? "unknown"})`);
  const vatIds = new Set((vat.data as { account_id: string }[]).map((p) => p.account_id));
  return (accounts.data as { id: string; code: string; name_sq: string; name_en: string | null; type: CaseAccountType }[])
    .filter((a) => !vatIds.has(a.id))
    .map((a) => ({ id: a.id, code: a.code, nameSq: a.name_sq, nameEn: a.name_en ?? a.name_sq, type: a.type }));
}

/** The cases posted in a month, oldest first. */
export async function listVatCases(db: Db, companyId: string, periodId: string): Promise<VatCaseRow[]> {
  const entries = await db.from("journal_entries").select("id, entry_no, entry_date").eq("company_id", companyId)
    .eq("period_id", periodId).eq("source", "vat_case").order("entry_date").order("entry_no");
  if (entries.error) throw new Error(`journal_entries failed (${entries.error.code ?? "unknown"})`);
  const rows = entries.data as { id: string; entry_no: string; entry_date: string }[];
  if (rows.length === 0) return [];
  const cases = await db.from("vat_cases").select("entry_id, kind, document_no, partner_name, base::text, vat::text")
    .eq("company_id", companyId).in("entry_id", rows.map((e) => e.id));
  if (cases.error) throw new Error(`vat_cases failed (${cases.error.code ?? "unknown"})`);
  const byEntry = new Map((cases.data as {
    entry_id: string; kind: CaseKind; document_no: string; partner_name: string; base: string; vat: string;
  }[]).map((c) => [c.entry_id, c]));
  return rows.flatMap((e) => {
    const c = byEntry.get(e.id);
    return c ? [{
      entryId: e.id, entryNo: e.entry_no, entryDate: e.entry_date, kind: c.kind,
      documentNo: c.document_no, partnerName: c.partner_name, base: c.base, vat: c.vat,
    }] : [];
  });
}
