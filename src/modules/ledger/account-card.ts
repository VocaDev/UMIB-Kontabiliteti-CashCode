// The posted lines of an account in a month, with the balance after each one (#353): the one read behind
// the account card (the CEO's and the accountant's, #180) and Libri i madh. Amounts are integer cents.
// A balance is debit − credit for every type of account, as in the trial balance (getChart).
import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { PeriodContext } from "../periods/queries";

type LineRow = {
  id: string; account_id: string; line_no: number; debit: string; credit: string; partner: { name: string } | null;
  journal_entries: { id: string; seq: string; entry_date: string; entry_no: string; description: string };
};
export type PostedLine = {
  id: string; account_id: string; entry_id: string; seq: string; entry_date: string; entry_no: string; description: string;
  /** The partner on this line, such as the customer on 2410. */
  partner: string | null;
  debit: bigint; credit: bigint;
};
export type CardLine = PostedLine & { running: bigint };

/**
 * The company's posted lines of the month in the order of the books: date, then posting order. Of every
 * account, or only of `accountId`. Read in pages, so a long month is never cut.
 */
export async function getPostedLines(
  { db, company, period }: Pick<PeriodContext, "db" | "company" | "period">, accountId?: string,
): Promise<PostedLine[]> {
  const rows = await readRows<LineRow>((from, to) => {
    const query = db.from("journal_lines")
      .select("id,account_id,line_no,debit::text,credit::text,partner:partners(name),journal_entries!inner(id,seq::text,entry_date,entry_no,description)")
      .eq("company_id", company.id).eq("journal_entries.period_id", period.id);
    return (accountId === undefined ? query : query.eq("account_id", accountId))
      .order("entry_id").order("line_no").range(from, to).overrideTypes<LineRow[], { merge: false }>();
  });
  rows.sort((a, b) => {
    const date = a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date);
    if (date) return date;
    const sequence = BigInt(a.journal_entries.seq) - BigInt(b.journal_entries.seq);
    return sequence === BigInt(0) ? a.line_no - b.line_no : sequence < BigInt(0) ? -1 : 1;
  });
  return rows.map(({ id, account_id, partner, debit, credit, journal_entries: { id: entry_id, ...entry } }) => (
    { id, account_id, entry_id, ...entry, partner: partner?.name ?? null, debit: toCents(debit), credit: toCents(credit) }));
}

/** Each line with the account's balance after it, from the opening balance on. */
export function withRunning(opening: bigint, lines: PostedLine[]): CardLine[] {
  let running = opening;
  return lines.map((line) => {
    running += line.debit - line.credit;
    return { ...line, running };
  });
}

/**
 * The card of one account, opened with its balance from getChart. The last `running` is the closing balance
 * of the trial balance; when it isn't, an entry was posted between the two reads.
 */
export async function getAccountCard(context: PeriodContext, account: { id: string; opening: bigint }): Promise<CardLine[]> {
  return withRunning(account.opening, await getPostedLines(context, account.id));
}
