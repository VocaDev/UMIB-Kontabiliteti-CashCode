// The ledger accounts a new bank account can book to (#155), for the "add a bank account" form.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import { getPostingAccounts } from "../ledger/queries";
import type { CompanyContext } from "../tenancy/queries";

export type LedgerAccountChoice = { id: string; code: string; name: string };

type AccountRow = { id: string; code: string; name_sq: string; name_en: string | null };

/**
 * The company's active bank accounts in the ledger that no bank account uses yet, by code (B16). A bank
 * account is one in the group of the company's bank posting account (its first two digits, 26 in the
 * template: 2610, 2620…), except the cash account (Arka). Without a bank posting account, every active
 * asset account is offered, as before. `preselected` is the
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
  const bankCode = accounts.find((account) => account.id === posting.get("bank"))?.code;
  const isBank = (account: AccountRow) =>
    !bankCode || (account.code.slice(0, 2) === bankCode.slice(0, 2) && account.id !== posting.get("cash"));
  const choices: LedgerAccountChoice[] = accounts.filter((account) => isBank(account) && !taken.has(account.id)).map((account) => ({
    id: account.id,
    code: account.code,
    name: language === "en" && account.name_en ? account.name_en : account.name_sq,
  }));
  const bank = posting.get("bank");
  return { choices, preselected: choices.some((choice) => choice.id === bank) ? bank! : null };
}
