import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import { periodKey } from "../periods/calendar";
import type { PeriodContext } from "../periods/queries";
import type { CompanyContext } from "../tenancy/queries";

type Draft = { id: string; entry_date: string; description: string; grp: string | null; question: string | null };
type Debit = { debit: string };
type Movement = Debit & { credit: string };
const zero = BigInt(0);

export async function getOwnerTrend({ db, company, period, periods }: PeriodContext) {
  const selected = periods.filter((row) => periodKey(row) <= periodKey(period))
    .sort((a, b) => periodKey(a).localeCompare(periodKey(b))).slice(-6);
  if (!selected.length) return [];

  type TrendRow = Movement & { period_id: string; accounts: { type: "revenue" | "expense" } };
  const rows = await readRows<TrendRow>((from, to) => db.from("account_balances")
    .select("period_id,debit::text,credit::text,accounts!inner(type)")
    .eq("company_id", company.id).in("period_id", selected.map(({ id }) => id))
    .in("accounts.type", ["revenue", "expense"]).order("period_id").order("account_id").range(from, to)
    .overrideTypes<TrendRow[], { merge: false }>());
  const totals = new Map(selected.map((period) => [period.id, { period, income: zero, expenses: zero }]));
  for (const row of rows) {
    const total = totals.get(row.period_id);
    if (!total) continue;
    const movement = toCents(row.debit) - toCents(row.credit);
    if (row.accounts.type === "revenue") total.income -= movement;
    else if (row.accounts.type === "expense") total.expenses += movement;
  }
  return [...totals.values()].map((total) => ({ ...total, profit: total.income - total.expenses }));
}

export async function getOwnerAccountCard({ db, company, period }: PeriodContext, account: { id: string; opening: bigint }) {
  type CardRow = Movement & {
    id: string; line_no: number;
    journal_entries: { seq: string; entry_date: string; entry_no: string; description: string };
  };
  const rows = await readRows<CardRow>((from, to) => db.from("journal_lines")
    .select("id,line_no,debit::text,credit::text,journal_entries!inner(seq::text,entry_date,entry_no,description)")
    .eq("company_id", company.id).eq("account_id", account.id).eq("journal_entries.period_id", period.id)
    .order("entry_id").order("line_no").range(from, to)
    .overrideTypes<CardRow[], { merge: false }>());
  rows.sort((a, b) => {
    const date = a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date);
    if (date) return date;
    const sequence = BigInt(a.journal_entries.seq) - BigInt(b.journal_entries.seq);
    return sequence === zero ? a.line_no - b.line_no : sequence < zero ? -1 : 1;
  });
  let running = account.opening;
  return rows.map(({ id, journal_entries, debit, credit }) => {
    const debitCents = toCents(debit);
    const creditCents = toCents(credit);
    running += debitCents - creditCents;
    const { entry_date, entry_no, description } = journal_entries;
    return { id, entry_date, entry_no, description, debit: debitCents, credit: creditCents, running };
  });
}

export async function getOwnerDrafts({ db, company }: CompanyContext) {
  const [drafts, lines] = await Promise.all([
    readRows<Draft>((from, to) => db.from("entry_drafts").select("id,entry_date,description,grp,question")
      .eq("company_id", company.id).eq("status", "draft")
      .order("entry_date", { ascending: false }).order("id").range(from, to)),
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
