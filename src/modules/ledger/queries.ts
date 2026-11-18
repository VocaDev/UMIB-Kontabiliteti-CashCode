// Reads of the real books, as the signed-in user: Row Level Security shows only the companies the
// user belongs to. Amounts are cast to text in the query (`debit::text`), so they never become a
// float on the way (notes/architecture.md, section 12).
import type { Account, AccountBalance, ChainLink, JournalEntry } from "@/lib/demo";
import { sumCents, toCents } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

export type LedgerCompany = { id: string; name: string; nui: string };
export type LedgerAccount = Account & { id: string; postable: boolean; active: boolean };
export type LedgerPeriod = { month: string; status: "open" | "sealed" };
export type JournalRow = JournalEntry & { totalDebit: bigint; totalCredit: bigint };

/** The seed companies the demo clients show (supabase/seed.sql); the real company is found by its NUI. */
export const DEMO_NUIS: Record<string, string> = { COMP_01: "300123456", COMP_02: "300654321" };

const ZERO = BigInt(0);

/** The real company behind a demo client, or null: no such company, not signed in, or no access. */
export async function findBooks(demoCompanyId: string): Promise<LedgerCompany | null> {
  const nui = DEMO_NUIS[demoCompanyId];
  if (!nui) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("companies").select("id, name, nui").eq("nui", nui).order("created_at").limit(1).maybeSingle();
    if (error) throw error;
    return data ? { id: data.id, name: data.name, nui: data.nui } : null;
  } catch (error) {
    // The demo data takes over (and says so) rather than a broken page.
    console.error("findBooks failed", error);
    return null;
  }
}

export async function getAccounts(companyId: string): Promise<LedgerAccount[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("accounts").select("id, code, name_sq, name_en, type, is_postable, is_active").eq("company_id", companyId).order("code");
  if (error) throw error;
  return (data ?? []).map((a) => ({
    id: a.id,
    code: a.code,
    nameSq: a.name_sq,
    nameEn: a.name_en ?? a.name_sq,
    type: a.type,
    postable: a.is_postable,
    active: a.is_active,
  }));
}

type EntryRow = {
  id: string;
  entry_no: string;
  entry_date: string;
  description: string;
  journal_lines: { line_no: number; account_id: string; debit: string; credit: string; description: string | null }[];
};

/** The company's entries, newest first, so what was just posted is on top. */
export async function getJournal(companyId: string, accounts: LedgerAccount[]): Promise<JournalRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("journal_entries")
    .select("id, entry_no, entry_date, description, journal_lines(line_no, account_id, debit::text, credit::text, description)")
    .eq("company_id", companyId)
    .order("seq", { ascending: false })
    .order("line_no", { referencedTable: "journal_lines" })
    .limit(200);
  if (error) throw error;
  const codes = new Map(accounts.map((a) => [a.id, a.code]));
  return ((data ?? []) as unknown as EntryRow[]).map((e) => {
    const lines = e.journal_lines.map((l) => ({
      lineNo: l.line_no,
      accountCode: codes.get(l.account_id) ?? "",
      description: l.description ?? "",
      debit: toCents(l.debit),
      credit: toCents(l.credit),
    }));
    return {
      id: e.id,
      companyId,
      entryNo: e.entry_no,
      entryDate: e.entry_date,
      description: e.description,
      lines,
      totalDebit: sumCents(lines.map((l) => l.debit)),
      totalCredit: sumCents(lines.map((l) => l.credit)),
    };
  });
}

/** The trial balance to date: the precomputed account_balances of every period, added up per account. */
export async function getAccountBalances(companyId: string, accounts: LedgerAccount[]): Promise<AccountBalance[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("account_balances").select("account_id, debit::text, credit::text").eq("company_id", companyId);
  if (error) throw error;
  const sums = new Map<string, { debit: bigint; credit: bigint }>();
  for (const row of (data ?? []) as unknown as { account_id: string; debit: string; credit: string }[]) {
    const s = sums.get(row.account_id) ?? { debit: ZERO, credit: ZERO };
    s.debit += toCents(row.debit);
    s.credit += toCents(row.credit);
    sums.set(row.account_id, s);
  }
  return accounts.map((a) => {
    const s = sums.get(a.id) ?? { debit: ZERO, credit: ZERO };
    return { code: a.code, nameSq: a.nameSq, nameEn: a.nameEn, type: a.type, opening: ZERO, debit: s.debit, credit: s.credit, closing: s.debit - s.credit };
  });
}

/** The months of the company and whether each is open or sealed, for the date guard of the form. */
export async function getPeriods(companyId: string): Promise<LedgerPeriod[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("periods").select("year, month, status").eq("company_id", companyId).order("year").order("month");
  if (error) throw error;
  return (data ?? []).map((p) => ({ month: `${p.year}-${String(p.month).padStart(2, "0")}`, status: p.status }));
}

/** The stored hash chain, oldest first. The hashed text is not stored: "Verify" rebuilds it in the database. */
export async function getChain(companyId: string): Promise<ChainLink[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("journal_entries").select("seq, entry_no, entry_date, prev_hash, hash").eq("company_id", companyId).order("seq").limit(1000);
  if (error) throw error;
  return (data ?? []).map((e) => ({ seq: Number(e.seq), entryNo: e.entry_no, entryDate: e.entry_date, text: "", prevHash: e.prev_hash, hash: e.hash }));
}

/** Today in Kosovo, as an ISO date: the day an entry is posted on by default, and "to date" on the reports. */
export function today(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Belgrade" });
}
