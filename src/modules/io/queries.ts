// Reads for the import pages, as the signed-in user, for the company of resolveCompany().
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";
import type { BatchStatus, BankAccountOption } from "./types";

export async function getRecentImports({ db, company }: CompanyContext) {
  const { data, error } = await db.from("import_batches").select("id,file_name,status,created_at")
    .eq("company_id", company.id).order("created_at", { ascending: false }).order("id", { ascending: false })
    .limit(10).overrideTypes<{ id: string; file_name: string; status: BatchStatus; created_at: string }[], { merge: false }>();
  if (error) throw error;
  return data ?? [];
}

/** The company's bank accounts for "Importo ekstraktin". */
export async function getBankAccounts({ db, company }: Pick<CompanyContext, "db" | "company">): Promise<BankAccountOption[]> {
  const rows = await readRows<{ id: string; bank_name: string; iban: string | null }>((from, to) =>
    db.from("bank_accounts").select("id, bank_name, iban").eq("company_id", company.id).order("bank_name").order("id").range(from, to),
  );
  return rows.map((a) => ({ id: a.id, label: a.iban ? `${a.bank_name} · ${a.iban}` : a.bank_name }));
}
