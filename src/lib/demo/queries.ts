// The reads the screens call, shaped like the queries.ts functions of the real modules:
// a company, a period, and a promise. When the ledger functions (#80) are ready, only
// this folder changes. An unknown company gets nothing back, as Row Level Security would.
import { createHash } from "node:crypto";
import { sumCents, toCents } from "../money";
import {
  accountBalances,
  balanceSheet,
  bankSummary,
  cashBalance,
  duplicateInvoices,
  expensesByCategory,
  hasValidVatRate,
  hashChain,
  inPeriod,
  isValidEntry,
  openByPartner,
  openTotals,
  partnerLedger,
  profitAndLoss,
  suppliersWithoutNui,
  upToEndOf,
  vatDue,
  withOpenAmounts,
} from "./books";
import { AI_ACTIONS, BANK_REASONS, DEMO_COMPANY_ID, DOCUMENTS, QUESTIONS, VAT_FILED, VAT_RATES, VAT_REGISTERED } from "./demo-only";
import { seed } from "./seed";
import type {
  Account,
  AccountBalance,
  AiAction,
  BalanceSheet,
  BankSummary,
  ChainLink,
  CloseItem,
  CloseKey,
  Company,
  ExpenseCategory,
  Invoice,
  InvoiceKind,
  JournalEntry,
  MonthClose,
  OpenTotals,
  OwnerQuestion,
  PartnerLedger,
  PartnerOpenAmount,
  Period,
  ProfitAndLoss,
  SentDocument,
  VatDue,
  VatRate,
  VatSteps,
} from "./types";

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

/** Regjistrimet: the period's entries with their debit and credit totals. */
export async function getJournal(companyId: string, period: Period): Promise<(JournalEntry & { totalDebit: bigint; totalCredit: bigint })[]> {
  return (await getJournalEntries(companyId, period)).map((e) => ({
    ...e,
    totalDebit: sumCents(e.lines.map((l) => l.debit)),
    totalCredit: sumCents(e.lines.map((l) => l.credit)),
  }));
}

/** Verifikimi i librave: the company's whole chain, oldest entry first. */
export async function getHashChain(companyId: string): Promise<ChainLink[]> {
  return hashChain(companyId, validEntries(companyId), (text) => createHash("sha256").update(text, "utf8").digest("hex"));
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

function invoicesUpTo(companyId: string, period: Period): Invoice[] {
  const { invoices, partners, bankLines } = seed();
  const issued = invoices.filter((i) => i.companyId === companyId && upToEndOf(i.issueDate, period));
  return withOpenAmounts(issued, partners, bankLines, period);
}

/** Kush më ka borxh: customers with open sales invoices at the end of the period. */
export async function getReceivables(companyId: string, period: Period): Promise<PartnerOpenAmount[]> {
  return openByPartner(invoicesUpTo(companyId, period), "sales");
}

export async function getReceivablesTotals(companyId: string, period: Period): Promise<OpenTotals> {
  return openTotals(await getReceivables(companyId, period));
}

/** Çka kam për të paguar: suppliers with open purchase invoices at the end of the period. */
export async function getPayables(companyId: string, period: Period): Promise<PartnerOpenAmount[]> {
  return openByPartner(invoicesUpTo(companyId, period), "purchase");
}

/** The partner page, up to the end of the period. Null for a partner of another company. */
export async function getPartnerLedger(companyId: string, partnerId: string, period: Period): Promise<PartnerLedger | null> {
  const partner = seed().partners.find((p) => p.id === partnerId && p.companyId === companyId);
  return partner ? partnerLedger(partner, invoicesUpTo(companyId, period), seed().bankLines, period) : null;
}

export async function getVatDue(companyId: string, period: Period): Promise<VatDue> {
  return vatDue(await getInvoices(companyId, period), period);
}

export async function getBankSummary(companyId: string, period: Period): Promise<BankSummary> {
  const lines = seed().bankLines.filter((l) => l.companyId === companyId);
  return bankSummary(await getAccountBalances(companyId, period), lines, isDemoCompany(companyId) ? BANK_REASONS : {}, period);
}

export async function getCashBalance(companyId: string, period: Period): Promise<bigint> {
  return cashBalance(await getAccountBalances(companyId, period));
}

// DEMO ONLY until the AI's drafts and questions are in the database (#80).
const isDemoCompany = (companyId: string) => companyId === DEMO_COMPANY_ID;

export async function getOwnerQuestions(companyId: string): Promise<OwnerQuestion[]> {
  if (!isDemoCompany(companyId)) return [];
  const { bankLines } = seed();
  return QUESTIONS.map(({ id, text, note, why, ...source }) => {
    const line = "bankLineId" in source ? bankLines.find((b) => b.id === source.bankLineId) : undefined;
    const amount = "amount" in source ? toCents(source.amount) : -(line?.amount ?? BigInt(0));
    return { id, text, note, why, amount };
  });
}

export async function getExpensesByCategory(companyId: string, period: Period): Promise<ExpenseCategory[]> {
  return expensesByCategory((await getProfitAndLoss(companyId, period)).expenses);
}

/** Dokumentet: what the owner sent, newest first, with what the AI read from the invoice or the question. */
export async function getDocuments(companyId: string): Promise<SentDocument[]> {
  if (!isDemoCompany(companyId)) return [];
  const { invoices, partners } = seed();
  const questions = await getOwnerQuestions(companyId);
  return DOCUMENTS.map(({ invoiceId, questionId, partnerName, ...doc }) => {
    const invoice = invoices.find((i) => i.id === invoiceId);
    const question = questions.find((q) => q.id === questionId);
    const readAs = invoice
      ? { partnerName: partners.find((p) => p.id === invoice.partnerId)?.name ?? "", amount: invoice.grossTotal }
      : question && partnerName
        ? { partnerName, amount: question.amount }
        : null;
    return { ...doc, readAs };
  });
}

/** The VAT rates, every row with its valid_from and valid_to. Reference data, the same for every company. */
export async function getVatRates(): Promise<VatRate[]> {
  return VAT_RATES;
}

/** Muaji: what is left before the month can be closed, the automatic checks and the VAT steps. */
export async function getMonthClose(companyId: string, period: Period): Promise<MonthClose> {
  const [docs, questions, bank, due, invoices, rates] = await Promise.all([
    getDocuments(companyId),
    getOwnerQuestions(companyId),
    getBankSummary(companyId, period),
    getVatDue(companyId, period),
    getInvoices(companyId, period),
    getVatRates(),
  ]);
  const registered = VAT_REGISTERED.has(companyId);
  const filed = VAT_FILED.has(`${companyId}|${period.year}-${period.month}`);
  // problems = how many things are wrong; the item is done when there are none.
  const item = (key: CloseKey, problems: number, href: string | null, extra: Partial<CloseItem> = {}): CloseItem => ({
    key,
    done: problems === 0,
    problems,
    checked: 0,
    names: [],
    href,
    ...extra,
  });

  const waiting = docs.filter((d) => d.status !== "recorded").length;
  const noNui = suppliersWithoutNui(invoices, seed().partners);

  const checklist = [
    item("documents", waiting, "/business-documents"),
    item("questions", questions.length, "/business-summary"),
    item("bank", bank.unmatched.length, "/business-bank"),
    ...(registered ? [item("vat", filed ? 0 : 1, "#vat")] : []),
  ];
  const checks = [
    item("duplicates", duplicateInvoices(invoices).length, "/sales", { checked: invoices.length }),
    item("vatRates", invoices.filter((i) => !hasValidVatRate(i, rates)).length, "/sales", { checked: invoices.length }),
    item("nui", noNui.length, "#vat", { names: noNui }),
  ];
  const left = [...checklist, ...checks].filter((i) => !i.done).length;
  // Step 1 (check the books) can't finish while a supplier's NUI is missing. TODO(#80): the filing steps are stored.
  const vat: VatSteps | null = registered ? { due, step: filed ? 4 : 1, blockedBy: noNui } : null;
  return { checklist, checks, left, vat };
}

/** Çka bëri AI-ja: the entries the AI prepared and the owner approved in the period. */
export async function getAiActions(companyId: string, period: Period): Promise<AiAction[]> {
  if (!isDemoCompany(companyId)) return [];
  const entries = validEntries(companyId);
  return AI_ACTIONS.flatMap((action) => {
    const entry = entries.find((e) => e.id === action.entryId);
    if (!entry || !inPeriod(action.approvedOn, period)) return [];
    return [{ ...action, entryNo: entry.entryNo, amount: sumCents(entry.lines.map((l) => l.debit)) }];
  });
}
