import { sumCents } from "@/lib/money";
import { readRows } from "@/lib/supabase/read";
import { getChart, getPostingAccounts, type Chart } from "@/modules/ledger/queries";
import { periodStart } from "@/modules/periods/calendar";
import type { PeriodContext } from "@/modules/periods/queries";
import { getBusinessSession } from "@/modules/tenancy/queries";
import { canAskClient, getBankMatching } from "./matching";
import type { MatchTargets } from "./target-choice";
import { getMatchTargets } from "./targets";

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

const NO_TARGETS: MatchTargets = { open: [], accounts: [] };

/**
 * What the bank screens show, for the own business and for the accountant's open client: every open line and the
 * lines matched from the chosen month on, what a line can be matched with by hand, and the cash in the till.
 */
export async function getBankView(context: PeriodContext, language: "sq" | "en") {
  const [session, posting, chart, matching] = await Promise.all([
    getBusinessSession(), getPostingAccounts(context), getChart(context), getBankMatching(context, periodStart(context.period)),
  ]);
  const [targets, canAsk] = await Promise.all([
    context.role !== "owner" && matching.open.length ? getMatchTargets(context, language) : NO_TARGETS,
    session ? canAskClient(context, session.user.id) : false,
  ]);
  // No bank account added yet: the books still show what the bank posting account (2610) holds.
  if (!matching.accounts.length) matching.booksBalance = (await getBookCash(context, chart, false)) ?? matching.booksBalance;
  const till = chart.balances.find((account) => account.id === posting.get("cash"))?.closing ?? null;
  return { matching, targets, canAsk, till };
}
