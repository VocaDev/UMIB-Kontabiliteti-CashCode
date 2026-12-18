// Libri i madh (#353): every account with movements in the month, with its opening balance, its posted lines
// and the balance after each. The totals come from the trial balance (getChart), the lines from the same
// read as the account card, so both are checked against each other here.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { sumCents } from "../../lib/money";
import { getPostedLines, withRunning, type CardLine, type PostedLine } from "../ledger/account-card";
import { getChart, type Chart } from "../ledger/queries";
import type { PeriodContext } from "../periods/queries";

export type LedgerAccount = Chart["balances"][number];
const zero = BigInt(0);

/** The accounts of Libri i madh. One with only an opening balance is in the trial balance, not here. */
export const movedAccounts = (chart: Pick<Chart, "balances">) =>
  chart.balances.filter(({ debit, credit }) => debit !== zero || credit !== zero);

/** False when an entry was posted between the read of the totals and the read of the lines. */
export const linesMatch = (account: LedgerAccount, lines: Pick<PostedLine, "debit" | "credit">[]) =>
  sumCents(lines.map((line) => line.debit)) === account.debit && sumCents(lines.map((line) => line.credit)) === account.credit;

/** The whole book of the month, for the Excel file, or null when the books changed while it was read. */
export async function getGeneralLedger(context: PeriodContext): Promise<{ account: LedgerAccount; lines: CardLine[] }[] | null> {
  const [chart, posted] = await Promise.all([getChart(context), getPostedLines(context)]);
  const byAccount = new Map<string, PostedLine[]>();
  for (const line of posted) {
    const list = byAccount.get(line.account_id);
    if (list) list.push(line);
    else byAccount.set(line.account_id, [line]);
  }
  const accounts = movedAccounts(chart);
  if (byAccount.size !== accounts.length || !accounts.every((account) => linesMatch(account, byAccount.get(account.id) ?? []))) return null;
  return accounts.map((account) => ({ account, lines: withRunning(account.opening, byAccount.get(account.id)!) }));
}
