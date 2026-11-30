import { sumCents, toCents } from "@/lib/money";
import { readRows } from "@/lib/supabase/read";
import { getChart, getPostingAccounts, type Chart } from "@/modules/ledger/queries";
import { periodEnd, periodStart } from "@/modules/periods/calendar";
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

type BankLineRow = { id: string; booking_date: string; amount: string; reference: string | null; counterparty: string | null;
  status: "imported" | "suggested" | "waiting_owner" | "reconciled" };

export async function getBank(context: PeriodContext) {
  const { db, company, period } = context;
  const [rows, chart] = await Promise.all([
    readRows<BankLineRow>((from, to) => db.from("bank_lines")
      .select("id,booking_date,amount::text,reference,counterparty,status")
      .eq("company_id", company.id).gte("booking_date", periodStart(period)).lte("booking_date", periodEnd(period))
      .order("booking_date", { ascending: false }).order("id").range(from, to)),
    getChart(context),
  ]);
  const lines = rows.map((row) => ({ ...row, amount: toCents(row.amount) }));
  return { lines, bookBalance: await getBookCash(context, chart, false) };
}
