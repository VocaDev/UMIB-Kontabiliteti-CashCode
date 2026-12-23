// The two automatic checks before the seal that only warn (product-spec.md, section 3; #352): entries
// posted outside working hours, and round amounts. They never block: period_checklist decides "ready".
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { fromCents, sumCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { PeriodContext } from "./queries";

/** Monday to Saturday, 07:00 to 20:00 in Kosovo. Small businesses work on Saturday, so only Sunday is off. */
export const WORKING_HOURS = { from: 7, to: 20, dayOff: "Sun" } as const;
/** An entry of at least 1,000.00 € whose total is a multiple of 500.00 €: rarely what an invoice comes to. */
export const ROUND_AMOUNT = { atLeastCents: BigInt(100_000), multipleOfCents: BigInt(50_000) } as const;
/** Round by nature or made by Kontix, or the mirror of an entry already checked. */
const NOT_CHECKED_FOR_ROUND = ["opening", "closing", "depreciation", "payroll", "stock", "tax", "reversal"];

export type CheckedEntry = { id: string; entry_no: string; source: string; posted_at: string; lines: { debit: string }[] };
export type EntryWarning = { id: string; entryNo: string };
export type EntryWarnings = { afterHours: EntryWarning[]; round: (EntryWarning & { amount: string })[] };

const KOSOVO = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Belgrade", weekday: "short", hour: "2-digit", hourCycle: "h23" });

export function outsideWorkingHours(postedAt: string): boolean {
  const parts = KOSOVO.formatToParts(new Date(postedAt));
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  const hour = Number(part("hour"));
  return part("weekday") === WORKING_HOURS.dayOff || hour < WORKING_HOURS.from || hour >= WORKING_HOURS.to;
}

export const isRoundAmount = (cents: bigint) =>
  cents >= ROUND_AMOUNT.atLeastCents && cents % ROUND_AMOUNT.multipleOfCents === BigInt(0);

export function checkEntries(entries: CheckedEntry[]): EntryWarnings {
  const warnings: EntryWarnings = { afterHours: [], round: [] };
  for (const { id, entry_no: entryNo, source, posted_at, lines } of entries) {
    if (outsideWorkingHours(posted_at)) warnings.afterHours.push({ id, entryNo });
    const total = sumCents(lines.map((line) => line.debit));
    if (!NOT_CHECKED_FOR_ROUND.includes(source) && isRoundAmount(total)) warnings.round.push({ id, entryNo, amount: fromCents(total) });
  }
  return warnings;
}

export async function getEntryWarnings({ db, company, period }: Pick<PeriodContext, "db" | "company" | "period">): Promise<EntryWarnings> {
  return checkEntries(await readRows<CheckedEntry>((from, to) => db.from("journal_entries")
    .select("id,entry_no,source,posted_at,lines:journal_lines(debit::text)")
    .eq("company_id", company.id).eq("period_id", period.id)
    .order("seq").range(from, to).overrideTypes<CheckedEntry[], { merge: false }>()));
}
