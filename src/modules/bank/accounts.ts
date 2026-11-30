// The ledger accounts a new bank account can book to (#155), for the "add a bank account" form.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import { getPostingAccounts } from "../ledger/queries";
import type { CompanyContext } from "../tenancy/queries";

export type LedgerAccountChoice = { id: string; code: string; name: string };

type AccountRow = { id: string; code: string; name_sq: string; name_en: string | null };

/**
 * The company's active asset accounts that no bank account uses yet, by code. `preselected` is the
 * company's bank posting account (2610 in the template) while it is still free, so the usual case is
 * one click; the user can pick another account (a second bank, 2620) from the list.
 */
export async function getBankLedgerChoices(context: CompanyContext, language: "sq" | "en" = "sq") {
  const { db, company } = context;
  const [accounts, used, posting] = await Promise.all([
    readRows<AccountRow>((from, to) => db.from("accounts").select("id, code, name_sq, name_en")
      .eq("company_id", company.id).eq("type", "asset").eq("is_active", true).eq("is_postable", true)
      .order("code").order("id").range(from, to)),
    readRows<{ account_id: string }>((from, to) => db.from("bank_accounts").select("account_id")
      .eq("company_id", company.id).order("id").range(from, to)),
    getPostingAccounts(context),
  ]);
  const taken = new Set(used.map((row) => row.account_id));
  const choices: LedgerAccountChoice[] = accounts.filter((account) => !taken.has(account.id)).map((account) => ({
    id: account.id,
    code: account.code,
    name: language === "en" && account.name_en ? account.name_en : account.name_sq,
  }));
  const bank = posting.get("bank");
  return { choices, preselected: choices.some((choice) => choice.id === bank) ? bank! : null };
}
