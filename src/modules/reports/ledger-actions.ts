"use server";

// The lines of one account of Libri i madh (#353), read when the account is unfolded, a part at a time.
// It only reads: the company is the one the user has open, checked again by RLS, and the balance after
// each line is computed here from the books, never taken from the browser.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { unstable_rethrow } from "next/navigation";
import { fromCents } from "../../lib/money";
import { getAccountCard } from "../ledger/account-card";
import { getChart } from "../ledger/queries";
import { periodKey } from "../periods/calendar";
import { resolveBusinessPeriod } from "../periods/queries";
import { linesMatch } from "./general-ledger";

/** What the page shows for the account. Amounts are decimal strings: a bigint can't cross to the browser. */
export type LedgerFigures = Record<"opening" | "debit" | "credit" | "closing", string>;
export type LedgerLinesInput = { companyId: string; period: string; accountId: string; offset: number; shown: LedgerFigures };
export type LedgerLine = {
  id: string; entryId: string; seq: string; date: string; entryNo: string; description: string; partner: string | null;
  debit: string; credit: string; running: string;
};
export type LedgerLinesResult =
  | { ok: true; lines: LedgerLine[]; total: number }
  // changed: another company or month is open now, or an entry was posted after the page was made.
  | { ok: false; code: "signedOut" | "changed" | "failed" };

const LINES_PER_PART = 200;

export async function loadLedgerLines({ companyId, period: key, accountId, offset, shown }: LedgerLinesInput): Promise<LedgerLinesResult> {
  try {
    if (!Number.isSafeInteger(offset) || offset < 0) return { ok: false, code: "failed" };
    const context = await resolveBusinessPeriod();
    if (context.status === "signedOut") return { ok: false, code: "signedOut" };
    if (context.status !== "ready") return { ok: false, code: "failed" };
    const period = context.periods.find((row) => periodKey(row) === key);
    if (context.company.id !== companyId || !period) return { ok: false, code: "changed" };

    const month = { ...context, period };
    const account = (await getChart(month)).balances.find((row) => row.id === accountId);
    if (!account) return { ok: false, code: "changed" };
    const lines = await getAccountCard(month, account);
    const same = (["opening", "debit", "credit", "closing"] as const).every((figure) => fromCents(account[figure]) === shown[figure]);
    if (!same || !linesMatch(account, lines)) return { ok: false, code: "changed" };
    return {
      ok: true, total: lines.length,
      lines: lines.slice(offset, offset + LINES_PER_PART).map((line) => ({
        id: line.id, entryId: line.entry_id, seq: line.seq, date: line.entry_date, entryNo: line.entry_no,
        description: line.description, partner: line.partner,
        debit: fromCents(line.debit), credit: fromCents(line.credit), running: fromCents(line.running),
      })),
    };
  } catch (error) {
    unstable_rethrow(error);
    // Only the error's code reaches the log.
    console.error("Could not read the ledger lines", typeof error === "object" && error && "code" in error ? error.code : undefined);
    return { ok: false, code: "failed" };
  }
}
