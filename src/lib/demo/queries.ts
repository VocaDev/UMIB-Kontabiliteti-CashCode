// The reads the screens call, shaped like the queries.ts functions of the real modules:
// a company, a period, and a promise. When the ledger functions (#80) are ready, only
// this folder changes. An unknown company gets nothing back, as Row Level Security would.
import { accountBalances, balanceSheet, inPeriod, isValidEntry, profitAndLoss, withOpenAmounts } from "./books";
import { seed } from "./seed";
import type { Account, AccountBalance, BalanceSheet, Company, Invoice, InvoiceKind, JournalEntry, Period, ProfitAndLoss } from "./types";

const hasCompany = (companyId: string) => seed().companies.some((c) => c.id === companyId);

/** Only the entries that keep the double-entry rules, oldest first. */
function validEntries(companyId: string): JournalEntry[] {
  const { accounts, entries } = seed();
  const codes = new Set(accounts.map((a) => a.code));
  return entries
    .filter((e) => e.companyId === companyId && isValidEntry(e, codes))
    .sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.entryNo.localeCompare(b.entryNo));
}

export async function getCompany(companyId: string): Promise<Company | null> {
  return seed().companies.find((c) => c.id === companyId) ?? null;
}

/** The chart of accounts. The seed has one Kosovo chart for every company (#72). */
export async function getAccounts(companyId: string): Promise<Account[]> {
  return hasCompany(companyId) ? seed().accounts : [];
}

export async function getJournalEntries(companyId: string, period: Period): Promise<JournalEntry[]> {
  return validEntries(companyId).filter((e) => inPeriod(e.entryDate, period));
}

export async function getAccountBalances(companyId: string, period: Period): Promise<AccountBalance[]> {
  return accountBalances(seed().accounts, validEntries(companyId), period);
}

export async function getProfitAndLoss(companyId: string, period: Period): Promise<ProfitAndLoss> {
  return profitAndLoss(await getAccountBalances(companyId, period));
}

export async function getBalanceSheet(companyId: string, period: Period): Promise<BalanceSheet> {
  return balanceSheet(await getAccountBalances(companyId, period));
}

/** The invoices issued in the period (sales, purchase or both), with what is paid and open at its end. */
export async function getInvoices(companyId: string, period: Period, kind?: InvoiceKind): Promise<Invoice[]> {
  const { invoices, partners, bankLines } = seed();
  const issued = invoices.filter((i) => i.companyId === companyId && inPeriod(i.issueDate, period) && (!kind || i.kind === kind));
  return withOpenAmounts(issued, partners, bankLines, period);
}
