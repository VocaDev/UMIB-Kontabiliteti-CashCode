// Every total the screens show is worked out here, in integer cents, never in a component.
import { fromCents, sumCents } from "../money";
import type {
  Account,
  AccountBalance,
  AccountType,
  AmountGroup,
  BalanceSheet,
  BankLine,
  BankSummary,
  ChainLink,
  ExpenseCategory,
  Invoice,
  InvoiceRow,
  JournalEntry,
  OpenTotals,
  Partner,
  PartnerLedger,
  PartnerOpenAmount,
  Period,
  ProfitAndLoss,
  VatDue,
  Why,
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
  const equity = group(balances, "equity", (b) => -b.closing);
  // No year has been closed into retained earnings in the demo data, so every
  // revenue and expense up to the end of the period is this year's profit.
  const currentProfit = -sumCents(balances.filter((b) => b.type === "revenue" || b.type === "expense").map((b) => b.closing));
  return {
    assets: group(balances, "asset", (b) => b.closing),
    liabilities: group(balances, "liability", (b) => -b.closing),
    equity,
    currentProfit,
    netWorth: equity.total + currentProfit,
  };
}

// The bank account of the chart (#72). TODO(#80): from the bank_accounts table and the statements.
const BANK_ACCOUNT = "2610";

/**
 * The statement's balance (every line up to the end of the period; the demo has no opening
 * balance) next to the books' balance. A line without a match is not in the books yet.
 */
export function bankSummary(balances: AccountBalance[], lines: BankLine[], reasons: Record<string, Why>, period: Period): BankSummary {
  const upTo = lines.filter((l) => upToEndOf(l.bookingDate, period)).map((l) => ({ ...l, why: reasons[l.id] ?? null }));
  const unmatched = upTo.filter((l) => !l.matchedEntryId);
  return {
    bankBalance: sumCents(upTo.map((l) => l.amount)),
    bookBalance: balances.find((b) => b.code === BANK_ACCOUNT)?.closing ?? ZERO,
    unexplained: sumCents(unmatched.map((l) => l.amount)),
    matched: upTo.filter((l) => l.matchedEntryId),
    unmatched,
  };
}

/**
 * Adds what was paid and what is still open, as the invoice_open_amounts view will.
 * A payment is a bank line matched to the invoice, up to the end of the period:
 * money in pays a sales invoice, money out pays a purchase invoice.
 */
export function withOpenAmounts(
  invoices: InvoiceRow[],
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
    const amountOpen = invoice.grossTotal - amountPaid;
    const late = amountOpen > ZERO && invoice.dueDate ? daysBetween(invoice.dueDate, periodEnd(period)) : 0;
    return { ...invoice, partnerName: partner.name, amountPaid, amountOpen, daysOverdue: Math.max(0, late) };
  });
}

/** The last day of the period, as an ISO date. */
export function periodEnd(p: Period): string {
  return `${periodKey(p)}-${String(new Date(Date.UTC(p.year, p.month, 0)).getUTCDate()).padStart(2, "0")}`;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** Kush më ka borxh (sales) and Çka kam për të paguar (purchase): open invoices per partner, largest first. */
export function openByPartner(invoices: Invoice[], kind: Invoice["kind"]): PartnerOpenAmount[] {
  const byPartner = new Map<string, PartnerOpenAmount>();
  for (const invoice of invoices) {
    if (invoice.kind !== kind || invoice.amountOpen <= ZERO) continue;
    const p = byPartner.get(invoice.partnerId) ?? {
      partnerId: invoice.partnerId,
      partnerName: invoice.partnerName,
      amountOpen: ZERO,
      oldestDueDate: null,
      daysOverdue: 0,
      invoices: [],
    };
    p.amountOpen += invoice.amountOpen;
    p.invoices.push(invoice);
    if (invoice.dueDate && (!p.oldestDueDate || invoice.dueDate < p.oldestDueDate)) p.oldestDueDate = invoice.dueDate;
    p.daysOverdue = Math.max(p.daysOverdue, invoice.daysOverdue);
    byPartner.set(invoice.partnerId, p);
  }
  return [...byPartner.values()].sort((a, b) => (a.amountOpen > b.amountOpen ? -1 : a.amountOpen < b.amountOpen ? 1 : 0));
}

/** The figures above the list: all that is open, and the part that is late. */
export function openTotals(rows: PartnerOpenAmount[]): OpenTotals {
  const late = rows.filter((r) => r.daysOverdue > 0);
  return {
    total: sumCents(rows.map((r) => r.amountOpen)),
    late: sumCents(late.map((r) => r.amountOpen)),
    lateCount: late.length,
    count: rows.length,
  };
}

/** One partner's invoices and the bank payments matched to them. Money in for a customer, money out for a supplier. */
export function partnerLedger(partner: Partner, invoices: Invoice[], bankLines: BankLine[], period: Period): PartnerLedger {
  const own = invoices.filter((i) => i.partnerId === partner.id);
  const payments = own.flatMap((invoice) =>
    bankLines
      .filter((b) => b.matchedInvoiceId === invoice.id && upToEndOf(b.bookingDate, period))
      .map((b) => ({
        id: b.id,
        date: b.bookingDate,
        description: b.description,
        amount: invoice.kind === "sales" ? b.amount : -b.amount,
        invoiceId: invoice.id,
      })),
  );
  const invoiced = sumCents(own.map((i) => i.grossTotal));
  const paid = sumCents(payments.map((p) => p.amount));
  return { partner, invoices: own, payments, invoiced, paid, open: invoiced - paid };
}

// The chart's VAT accounts (#72). TODO(#80): from the VAT codes on the journal lines.
const VAT_PAYABLE = "4720";
const VAT_DEDUCTIBLE = "4710";

/** The month's VAT to pay: output VAT minus deductible VAT, due by the 20th of the next month (notes/kosovo-rules.md). */
export function vatDue(balances: AccountBalance[], period: Period): VatDue {
  const movement = (code: string) => balances.find((b) => b.code === code);
  const output = (movement(VAT_PAYABLE)?.credit ?? ZERO) - (movement(VAT_PAYABLE)?.debit ?? ZERO);
  const input = (movement(VAT_DEDUCTIBLE)?.debit ?? ZERO) - (movement(VAT_DEDUCTIBLE)?.credit ?? ZERO);
  const next = period.month === 12 ? { year: period.year + 1, month: 1 } : { year: period.year, month: period.month + 1 };
  return { period, amount: output - input, dueDate: `${periodKey(next)}-20` };
}

// The owner's categories (spec section 5, Shpenzimet) by expense account of the chart (#72).
// TODO(#80): from the company's categories table. Every other expense account is "other".
const CATEGORY_ACCOUNTS: [Exclude<ExpenseCategory["key"], "other">, string[]][] = [
  ["rent", ["6020"]],
  ["electricity", ["6200", "6510"]],
  ["suppliers", ["6010", "6030"]],
  ["salaries", ["6100", "6110"]],
];

/** Shpenzimet sipas kategorive, from the expense lines of the profit and loss. */
export function expensesByCategory(expenses: AmountGroup): ExpenseCategory[] {
  const taken = new Set(CATEGORY_ACCOUNTS.flatMap(([, codes]) => codes));
  const groups: [ExpenseCategory["key"], (code: string) => boolean][] = [
    ...CATEGORY_ACCOUNTS.map(([key, codes]): [ExpenseCategory["key"], (code: string) => boolean] => [key, (code) => codes.includes(code)]),
    ["other", (code) => !taken.has(code)],
  ];
  return groups.map(([key, has]) => {
    const lines = expenses.lines.filter((line) => has(line.accountCode));
    return { key, total: sumCents(lines.map((line) => line.amount)), lines };
  });
}

const GENESIS = "0".repeat(64);
const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\n/g, "\\n");

/**
 * The hash chain in format v2 (notes/architecture.md, section 7): each entry's canonical text
 * ends with the previous hash, so changing one cent changes that hash and every one after it.
 * The demo entries have no partner, VAT code or reversal on their lines, so those are "-".
 * TODO(#80): verify_chain compares with the hashes stored at posting.
 */
export function hashChain(companyId: string, entries: JournalEntry[], sha256: (text: string) => string): ChainLink[] {
  let prevHash = GENESIS;
  return entries.map((entry, i) => {
    const head = ["v2", companyId, i + 1, entry.entryNo, entry.entryDate, escapeText(entry.description), "-", prevHash].join("|");
    const lines = entry.lines.map((l) => ["L", l.lineNo, l.accountCode, fromCents(l.debit), fromCents(l.credit), "-", "-", "-"].join("|"));
    const text = [head, ...lines].join("\n");
    const link = { seq: i + 1, entryNo: entry.entryNo, entryDate: entry.entryDate, text, prevHash, hash: sha256(text) };
    prevHash = link.hash;
    return link;
  });
}

// The VAT rates in percent (notes/database.md, vat_rates). TODO(#80): read from the vat_rates table.
const VAT_RATES = [18, 8, 0];

/** An invoice's VAT is one of the rates applied to its net, rounded to the cent. */
export function hasValidVatRate(invoice: InvoiceRow): boolean {
  return VAT_RATES.some((rate) => (invoice.netTotal * BigInt(rate) + BigInt(50)) / BigInt(100) === invoice.vatTotal);
}

/** Invoices that look like a second copy: the same partner, number and total (plan 1.3). */
export function duplicateInvoices(invoices: InvoiceRow[]): InvoiceRow[] {
  const key = (i: InvoiceRow) => `${i.kind}|${i.partnerId}|${i.number.trim().toUpperCase()}|${i.grossTotal}`;
  return invoices.filter((i, n) => invoices.findIndex((other) => key(other) === key(i)) !== n);
}

// The bank and cash accounts of the chart (#72). TODO(#80): from the bank_accounts table.
const CASH_ACCOUNTS = ["2610", "2620", "2650"];

/** Money in the bank and the till at the end of the period, per the books. */
export function cashBalance(balances: AccountBalance[]): bigint {
  return sumCents(balances.filter((b) => CASH_ACCOUNTS.includes(b.code)).map((b) => b.closing));
}
