// Every total the screens show is worked out here, in integer cents, never in a component.
import { sumCents } from "../money";
import type {
  Account,
  AccountBalance,
  AccountType,
  AmountGroup,
  BalanceSheet,
  BankLine,
  Invoice,
  JournalEntry,
  Partner,
  Period,
  ProfitAndLoss,
} from "./types";

const ZERO = BigInt(0);

const periodKey = (p: Period) => `${p.year}-${String(p.month).padStart(2, "0")}`;
export const inPeriod = (isoDate: string, p: Period) => isoDate.slice(0, 7) === periodKey(p);
export const upToEndOf = (isoDate: string, p: Period) => isoDate.slice(0, 7) <= periodKey(p);

/**
 * The double-entry rules (AGENTS.md, invariants 1 and 5): at least 2 lines, each line a
 * debit or a credit above zero but not both, a known account, and debit = credit.
 * Entries that break them are never shown.
 */
export function isValidEntry(entry: JournalEntry, accountCodes: ReadonlySet<string>): boolean {
  if (entry.lines.length < 2) return false;
  const linesOk = entry.lines.every(
    (l) => accountCodes.has(l.accountCode) && l.debit >= ZERO && l.credit >= ZERO && (l.debit > ZERO) !== (l.credit > ZERO),
  );
  return linesOk && sumCents(entry.lines.map((l) => l.debit)) === sumCents(entry.lines.map((l) => l.credit));
}

/** The trial balance: what came before the period, the period's debits and credits, and the closing balance. */
export function accountBalances(accounts: Account[], entries: JournalEntry[], period: Period): AccountBalance[] {
  const sums = new Map<string, { opening: bigint; debit: bigint; credit: bigint }>();
  for (const entry of entries) {
    if (!upToEndOf(entry.entryDate, period)) continue;
    const current = inPeriod(entry.entryDate, period);
    for (const line of entry.lines) {
      const s = sums.get(line.accountCode) ?? { opening: ZERO, debit: ZERO, credit: ZERO };
      if (current) {
        s.debit += line.debit;
        s.credit += line.credit;
      } else {
        s.opening += line.debit - line.credit;
      }
      sums.set(line.accountCode, s);
    }
  }
  return accounts.flatMap((account) => {
    const s = sums.get(account.code);
    return s ? [{ ...account, ...s, closing: s.opening + s.debit - s.credit }] : [];
  });
}

function group(balances: AccountBalance[], type: AccountType, amountOf: (b: AccountBalance) => bigint): AmountGroup {
  const lines = balances
    .filter((b) => b.type === type)
    .map((b) => ({ accountCode: b.code, nameSq: b.nameSq, nameEn: b.nameEn, amount: amountOf(b) }))
    .filter((line) => line.amount !== ZERO);
  return { total: sumCents(lines.map((line) => line.amount)), lines };
}

/** Të ardhurat, Shpenzimet, Fitimi: the period's movements on revenue and expense accounts. */
export function profitAndLoss(balances: AccountBalance[]): ProfitAndLoss {
  const revenue = group(balances, "revenue", (b) => b.credit - b.debit);
  const expenses = group(balances, "expense", (b) => b.debit - b.credit);
  return { revenue, expenses, profit: revenue.total - expenses.total };
}

/** Çka kam, Çka kam borxh: the closing balances at the end of the period. */
export function balanceSheet(balances: AccountBalance[]): BalanceSheet {
  return {
    assets: group(balances, "asset", (b) => b.closing),
    liabilities: group(balances, "liability", (b) => -b.closing),
    equity: group(balances, "equity", (b) => -b.closing),
    // No year has been closed into retained earnings in the demo data, so every
    // revenue and expense up to the end of the period is this year's profit.
    currentProfit: -sumCents(balances.filter((b) => b.type === "revenue" || b.type === "expense").map((b) => b.closing)),
  };
}

/**
 * Adds what was paid and what is still open, as the invoice_open_amounts view will.
 * A payment is a bank line matched to the invoice, up to the end of the period:
 * money in pays a sales invoice, money out pays a purchase invoice.
 */
export function withOpenAmounts(
  invoices: Omit<Invoice, "partnerName" | "amountPaid" | "amountOpen">[],
  partners: Partner[],
  bankLines: BankLine[],
  period: Period,
): Invoice[] {
  return invoices.map((invoice) => {
    const partner = partners.find((p) => p.id === invoice.partnerId);
    if (!partner) throw new Error(`Invoice ${invoice.id} has an unknown partner ${invoice.partnerId}`);
    const amountPaid = sumCents(
      bankLines
        .filter((b) => b.matchedInvoiceId === invoice.id && upToEndOf(b.bookingDate, period))
        .map((b) => (invoice.kind === "sales" ? b.amount : -b.amount)),
    );
    return { ...invoice, partnerName: partner.name, amountPaid, amountOpen: invoice.grossTotal - amountPaid };
  });
}
