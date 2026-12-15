import { sumCents } from "@/lib/money";
import { readRows } from "@/lib/supabase/read";
import { getPostingAccounts, type Chart } from "@/modules/ledger/queries";
import type { PeriodContext } from "@/modules/periods/queries";

export async function getBookCash(context: PeriodContext, chart: Chart, includeTill: boolean) {
  const { db, company } = context;
  const [accounts, posting] = await Promise.all([
    readRows<{ account_id: string }>((from, to) => db.from("bank_accounts")
      .select("account_id").eq("company_id", company.id).order("id").range(from, to)),
    getPostingAccounts(context),
  ]);
  const ids = new Set([...accounts.map((row) => row.account_id), posting.get("bank")]);
  if (includeTill) ids.add(posting.get("cash"));
  const balances = chart.balances.filter((account) => ids.has(account.id));
  return balances.length ? sumCents(balances.map((account) => account.closing)) : null;
}
