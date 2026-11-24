// Reads for the opening balances (#121). They take the user's own Supabase client, so Row Level Security applies.
// Relative imports, so vitest can load the action that uses them.
import { toCents } from "../../lib/money";
import type { createClient } from "../../lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type OpeningEntry = { id: string; entryNo: string; entryDate: string; description: string };
export type OpeningLine = { code: string; nameSq: string; nameEn: string; debit: bigint; credit: bigint };

/** The company's opening entry that is still in force: one that no reversing entry (Storno) points to. null if there is none. */
export async function getActiveOpening(db: Db, companyId: string): Promise<OpeningEntry | null> {
  const opened = await db.from("journal_entries").select("id, entry_no, entry_date, description")
    .eq("company_id", companyId).eq("source", "opening");
  if (opened.error) throw opened.error;
  if (!opened.data?.length) return null;

  const reversals = await db.from("journal_entries").select("reversal_of")
    .eq("company_id", companyId).in("reversal_of", opened.data.map((entry) => entry.id));
  if (reversals.error) throw reversals.error;
  const reversed = new Set((reversals.data ?? []).map((row) => row.reversal_of));

  const active = opened.data.find((entry) => !reversed.has(entry.id));
  return active ? { id: active.id, entryNo: active.entry_no, entryDate: active.entry_date, description: active.description } : null;
}

/** The lines of one posted entry, for the read-only view. */
export async function getOpeningLines(db: Db, companyId: string, entryId: string): Promise<OpeningLine[]> {
  const { data, error } = await db.from("journal_lines")
    .select("line_no, debit::text, credit::text, account:accounts!inner(code, name_sq, name_en)")
    .eq("company_id", companyId).eq("entry_id", entryId).order("line_no")
    .overrideTypes<{ line_no: number; debit: string; credit: string; account: { code: string; name_sq: string; name_en: string | null } }[], { merge: false }>();
  if (error) throw error;
  return data.map((row) => ({
    code: row.account.code, nameSq: row.account.name_sq, nameEn: row.account.name_en ?? row.account.name_sq,
    debit: toCents(row.debit), credit: toCents(row.credit),
  }));
}

/** The first day of the first open period: the date of the opening entry. null if the company has no open period. */
export async function getOpeningDate(db: Db, companyId: string): Promise<string | null> {
  const { data, error } = await db.from("periods").select("year, month")
    .eq("company_id", companyId).eq("status", "open")
    .order("year", { ascending: true }).order("month", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return data ? `${data.year}-${String(data.month).padStart(2, "0")}-01` : null;
}
