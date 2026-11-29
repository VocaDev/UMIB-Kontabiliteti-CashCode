// Reads for the import pages, as the signed-in user, for the company of resolveCompany().
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";
import type { BankAccountOption } from "./types";

/** The company's bank accounts for "Importo ekstraktin". */
export async function getBankAccounts({ db, company }: Pick<CompanyContext, "db" | "company">): Promise<BankAccountOption[]> {
  const rows = await readRows<{ id: string; bank_name: string; iban: string | null }>((from, to) =>
    db.from("bank_accounts").select("id, bank_name, iban").eq("company_id", company.id).order("bank_name").order("id").range(from, to),
  );
  return rows.map((a) => ({ id: a.id, label: a.iban ? `${a.bank_name} · ${a.iban}` : a.bank_name }));
}
