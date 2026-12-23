// The rows of each export, from data already read. Pure functions, so they are tested without a database.
import type { AmountGroup, BalanceSheet, ProfitAndLoss } from "../ledger/figures";
import { periodEnd, type Period } from "../periods/calendar";
import type { SmallBookRow } from "../quarter/queries";
import type { getGeneralLedger } from "../reports/general-ledger";
import type { Chart } from "../ledger/queries";
import type { getJournal } from "../ledger/queries";
import { sumCents } from "../../lib/money";
import { ATK_HEADINGS } from "./atk-headings";
import { amount, atkDate, text } from "./csv";
import type { Heading } from "./xlsx";

export type VatBook = "sales" | "purchases";

// ATK's column order (notes/kosovo-rules.md, sections 1 and 2), as the views vat_sales_book and
// vat_purchase_book name them. Columns 1 to 5 come first: date, invoice number, name, NUI, VAT number.
export const VAT_BOOK_COLUMNS = {
  sales: ["c9", "c10a", "c10b", "c10c", "c10", "c11", "c12", "c16", "c20", "c24", "c28", "k1",
    "c14", "c18", "c22", "c26", "k2", "c30"],
  purchases: ["c31", "c32", "c33", "c34", "c35", "c39", "c43", "c47", "c53", "c57", "c61", "c65", "k1",
    "c37", "c41", "c45", "c49", "c51", "c55", "c59", "c63", "k2", "c67"],
} as const;

type AmountColumn = (typeof VAT_BOOK_COLUMNS)[VatBook][number];
export type VatBookRow = {
  entry_date: string; document_no: string; partner_name: string | null; partner_nui: string | null;
  partner_vat_number: string | null;
} & Partial<Record<AmountColumn, string>>;

// The header is ATK's column names: 1 … 5, then 9, 10a, …, K1, …
const label = (column: string) => (column.startsWith("k") ? column.toUpperCase() : column.slice(1));

// Column 4 when the partner has no NUI: ATK's special codes for a row of that kind (notes/kosovo-rules.md).
// Sales: 2 services abroad, 3 exports, 4 and 5 adjustments to increase VAT, 6 reverse charge.
// Purchases: 8 imports, 9 and 10 adjustments to reduce VAT, 11 expenditures abroad (the reverse charge).
const SPECIAL_CODES: Record<VatBook, [AmountColumn[], string][]> = {
  sales: [[["c28"], "6"], [["c11"], "3"], [["c10a"], "2"], [["c24"], "4"], [["c26"], "5"]],
  purchases: [[["c65"], "11"], [["c35", "c37", "c39", "c41"], "8"], [["c61"], "9"], [["c63"], "10"]],
};
const isZero = (value: string | undefined) => !value || /^-?0+(\.0+)?$/.test(value);

function partnerCode(book: VatBook, row: VatBookRow): string {
  if (row.partner_nui) return row.partner_nui;
  return SPECIAL_CODES[book].find(([columns]) => columns.some((column) => !isZero(row[column])))?.[1] ?? "";
}

/** A VAT book of one month. An empty month is ATK's "0" row: code 0 in column 4 and every amount 0. */
export function vatBookRows(book: VatBook, rows: VatBookRow[], period: Period): string[][] {
  const columns = VAT_BOOK_COLUMNS[book];
  const header = ["1", "2", "3", "4", "5", ...columns.map(label)];
  if (!rows.length) return [header, [atkDate(periodEnd(period)), "", "", "0", "", ...columns.map(() => "0.00")]];
  return [header, ...rows.map((row) => [
    atkDate(row.entry_date), text(row.document_no), text(row.partner_name), text(partnerCode(book, row)),
    text(row.partner_vat_number), ...columns.map((column) => amount(row[column] ?? "0")),
  ])];
}

/**
 * The same book in the layout of ATK's Excel template (atk-headings.ts): three heading rows, and each row numbered in
 * the first column ("Nr.").
 */
export function atkVatBook(book: VatBook, rows: string[][]): { rows: string[][]; heading: Heading } {
  const { rows: headings, merges } = ATK_HEADINGS[book];
  return { rows: [...headings, ...rows.slice(1).map((row, i) => [String(i + 1), ...row])], heading: { rows: headings.length, merges } };
}

// ATK's columns for a business without VAT (notes/kosovo-rules.md, sections 3 and 4): a … d, and a … g. Kontix doesn't know
// a sale abroad or an import here, so those columns are 0 and the total is the domestic ones.
const SMALL_BOOK_COLUMNS = { sales: ["a", "b", "c", "d"], purchases: ["a", "b", "c", "d", "e", "f", "g"] } as const;

/**
 * A book of one quarter of a business without VAT (#392). A sale without a buyer is code 1, the daily turnover of the
 * fiscal device; a purchase without the seller's NUI stays empty, so it is seen and filled in.
 */
export function smallBookRows(book: VatBook, rows: SmallBookRow[], lastDay: string): string[][] {
  const columns = SMALL_BOOK_COLUMNS[book];
  const header = ["1", "2", "3", "4", ...columns];
  if (!rows.length) return [header, [atkDate(lastDay), "", "", "0", ...columns.map(() => "0.00")]];
  return [header, ...rows.map((row) => {
    const total = sumCents([row.a, row.b ?? "0", row.c ?? "0"]);
    const cells: string[] = book === "sales" ? [amount(row.a), "0.00", "0.00", amount(total)]
      : [amount(row.a), amount(row.b ?? "0"), amount(row.c ?? "0"), "0.00", "0.00", "0.00", amount(total)];
    return [atkDate(row.entry_date), text(row.document_no), text(row.partner_name), text(row.partner_nui ?? (book === "sales" && !row.partner_name ? "1" : "")), ...cells];
  })];
}

type Labels = Record<"date" | "entryNo" | "description" | "accountCode" | "account" | "debit" | "credit"
  | "opening" | "closing" | "total", string>;
type Entry = Awaited<ReturnType<typeof getJournal>>[number];

/** The journal of one month: one row per line, in the order of the screen. */
export function journalRows(entries: Entry[], lang: "sq" | "en", labels: Labels): string[][] {
  return [
    [labels.date, labels.entryNo, labels.description, labels.accountCode, labels.account, labels.debit, labels.credit],
    ...entries.flatMap((entry) => entry.lines.map((line) => [
      atkDate(entry.entry_date), text(entry.entry_no), text(entry.description), text(line.account.code),
      text(lang === "sq" ? line.account.name_sq : line.account.name_en ?? line.account.name_sq),
      amount(line.debit), amount(line.credit),
    ])),
  ];
}

/**
 * The trial balance at the end of the month: every account with a balance or a movement, as the
 * Raportet screen reads it (account_balances). Opening and closing are debit − credit.
 */
export function trialBalanceRows(chart: Chart, lang: "sq" | "en", labels: Labels): string[][] {
  const zero = BigInt(0);
  const accounts = chart.balances.filter((a) => a.opening !== zero || a.debit !== zero || a.credit !== zero);
  const sum = (pick: (a: (typeof accounts)[number]) => bigint) => accounts.reduce((total, a) => total + pick(a), zero);
  return [
    [labels.accountCode, labels.account, labels.opening, labels.debit, labels.credit, labels.closing],
    ...accounts.map((a) => [text(a.code), text(lang === "sq" ? a.nameSq : a.nameEn), amount(a.opening), amount(a.debit),
      amount(a.credit), amount(a.closing)]),
    [labels.total, "", amount(sum((a) => a.opening)), amount(sum((a) => a.debit)), amount(sum((a) => a.credit)),
      amount(sum((a) => a.closing))],
  ];
}

type LedgerBook = NonNullable<Awaited<ReturnType<typeof getGeneralLedger>>>;

/**
 * Libri i madh of one month (#353): for each account its opening balance, a row per posted line with the
 * balance after it, then its totals and closing balance. The account is on every row, so a spreadsheet can
 * filter by it. Balances are debit − credit, as in the trial balance.
 */
export function generalLedgerRows(book: LedgerBook, lang: "sq" | "en", labels: Labels & Record<"partner" | "running", string>): string[][] {
  return [
    [labels.accountCode, labels.account, labels.date, labels.entryNo, labels.description, labels.partner,
      labels.debit, labels.credit, labels.running],
    ...book.flatMap(({ account, lines }) => {
      const name = [text(account.code), text(lang === "sq" ? account.nameSq : account.nameEn)];
      return [
        [...name, "", "", labels.opening, "", "", "", amount(account.opening)],
        ...lines.map((line) => [...name, atkDate(line.entry_date), text(line.entry_no), text(line.description), text(line.partner),
          amount(line.debit), amount(line.credit), amount(line.running)]),
        [...name, "", "", labels.closing, "", amount(account.debit), amount(account.credit), amount(account.closing)],
      ];
    }),
  ];
}

type StatementLabels = Record<"accountCode" | "account" | "amount" | "totalRevenue" | "totalExpenses" | "profit"
  | "totalAssets" | "totalLiabilities" | "currentProfit" | "totalEquity" | "totalLiabilitiesEquity", string>;

const statementHeader = (labels: StatementLabels) => [labels.accountCode, labels.account, labels.amount];
const totalRow = (label: string, value: bigint) => [label, "", amount(value)];
const accountRows = (group: AmountGroup, lang: "sq" | "en") => group.lines.map((line) =>
  [text(line.accountCode), text(lang === "sq" ? line.nameSq : line.nameEn), amount(line.amount)]);

/** The income statement of the month: each revenue and expense account, their totals and the profit. */
export function incomeStatementRows(pl: ProfitAndLoss, lang: "sq" | "en", labels: StatementLabels): string[][] {
  return [
    statementHeader(labels),
    ...accountRows(pl.revenue, lang), totalRow(labels.totalRevenue, pl.revenue.total),
    ...accountRows(pl.expenses, lang), totalRow(labels.totalExpenses, pl.expenses.total),
    totalRow(labels.profit, pl.profit),
  ];
}

/** The balance sheet at the end of the month. Equity includes the profit that is not closed into an account yet. */
export function balanceSheetRows(balance: BalanceSheet, lang: "sq" | "en", labels: StatementLabels): string[][] {
  return [
    statementHeader(labels),
    ...accountRows(balance.assets, lang), totalRow(labels.totalAssets, balance.assets.total),
    ...accountRows(balance.liabilities, lang), totalRow(labels.totalLiabilities, balance.liabilities.total),
    ...accountRows(balance.equity, lang), totalRow(labels.currentProfit, balance.currentProfit),
    totalRow(labels.totalEquity, balance.netWorth),
    totalRow(labels.totalLiabilitiesEquity, balance.liabilities.total + balance.netWorth),
  ];
}
