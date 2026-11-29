import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { PeriodContext } from "../periods/queries";
import type { CompanyContext } from "../tenancy/queries";

type Draft = { id: string; entry_date: string; description: string; grp: string | null; question: string | null };
type Debit = { debit: string };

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
