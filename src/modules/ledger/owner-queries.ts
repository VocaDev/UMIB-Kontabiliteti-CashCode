import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { periodKey } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import type { CompanyContext } from "../tenancy/queries";
import { DRAFT_REQUESTS, type DraftRequestRow } from "../documents/questions";
import { getAccountCard } from "./account-card";
import { getClosingLines } from "./queries";

type Draft = { id: string; entry_date: string; description: string; grp: string | null; question: string | null;
  /** The questions about it, answered or not (#389). */
  requests?: DraftRequestRow[] };
type Debit = { debit: string };
type Movement = Debit & { credit: string };
const zero = BigInt(0);

export async function getOwnerTrend(context: PeriodContext) {
  const { db, company, period, periods } = context;
  const selected = periods.filter((row) => periodKey(row) <= periodKey(period))
    .sort((a, b) => periodKey(a).localeCompare(periodKey(b))).slice(-6);
  if (!selected.length) return [];

  type TrendRow = Movement & { period_id: string; accounts: { type: "revenue" | "expense" } };
  const [rows, closingLines] = await Promise.all([
    readRows<TrendRow>((from, to) => db.from("account_balances")
      .select("period_id,debit::text,credit::text,accounts!inner(type)")
      .eq("company_id", company.id).in("period_id", selected.map(({ id }) => id))
      .in("accounts.type", ["revenue", "expense"]).order("period_id").order("account_id").range(from, to)
      .overrideTypes<TrendRow[], { merge: false }>()),
    getClosingLines(context, selected),
  ]);
  const totals = new Map(selected.map((period) => [period.id, { period, income: zero, expenses: zero }]));
  const movements = [
    ...rows.map((row) => ({ periodId: row.period_id, type: row.accounts.type, amount: toCents(row.debit) - toCents(row.credit) })),
    ...closingLines.map((line) => ({ ...line, amount: -line.amount })),
  ];
  for (const { periodId, type, amount } of movements) {
    const total = totals.get(periodId);
    if (!total) continue;
    if (type === "revenue") total.income -= amount;
    else if (type === "expense") total.expenses += amount;
  }
  return [...totals.values()].map((total) => ({ ...total, profit: total.income - total.expenses }));
}

/** The CEO's account card: the same read as the accountant's card and Libri i madh. */
export function getOwnerAccountCard(context: PeriodContext, account: { id: string; opening: bigint }) {
  return getAccountCard(context, account);
}

export async function getOwnerDrafts({ db, company }: CompanyContext) {
  const [drafts, lines] = await Promise.all([
    readRows<Draft>((from, to) => db.from("entry_drafts").select(`id,entry_date,description,grp,question,${DRAFT_REQUESTS}`)
      .eq("company_id", company.id).eq("status", "draft")
      .order("entry_date", { ascending: false }).order("id").range(from, to)
      .overrideTypes<Draft[], { merge: false }>()),
    readRows<Debit & { draft_id: string }>((from, to) => db.from("entry_draft_lines")
      .select("draft_id,debit::text,entry_drafts!inner(status)")
      .eq("company_id", company.id).eq("entry_drafts.status", "draft")
      .order("id").range(from, to)),
  ]);
  const totals = new Map<string, bigint>();
  for (const line of lines) totals.set(line.draft_id, (totals.get(line.draft_id) ?? BigInt(0)) + toCents(line.debit));
  return drafts.map((draft) => ({ ...draft, total: totals.get(draft.id) ?? null }));
}

export async function getOwnerRecentEntries({ db, company, period }: PeriodContext) {
  const { data: entries, error } = await db.from("journal_entries").select("id,entry_no,entry_date,description")
    .eq("company_id", company.id).eq("period_id", period.id)
    .order("entry_date", { ascending: false }).order("seq", { ascending: false }).limit(8);
  if (error) throw error;
  if (!entries.length) return [];

  const lines = await readRows<Debit & { entry_id: string }>((from, to) => db.from("journal_lines").select("entry_id,debit::text")
    .eq("company_id", company.id).in("entry_id", entries.map(({ id }) => id))
    .order("id").range(from, to));
  const totals = new Map<string, bigint>();
  for (const line of lines) totals.set(line.entry_id, (totals.get(line.entry_id) ?? BigInt(0)) + toCents(line.debit));
  return entries.map((entry) => {
    const total = totals.get(entry.id);
    if (total === undefined) throw new Error("Missing journal lines");
    return { ...entry, total };
  });
}
