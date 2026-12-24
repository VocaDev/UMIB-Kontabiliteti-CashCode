// The export routes of src/app/api/export/. Here, in the module, so they are tested like the rest of it.
import { unstable_rethrow } from "next/navigation";
import { serverT } from "../../components/business/i18n";
import { balanceSheet, profitAndLoss } from "../ledger/figures";
import { getOwnerAccountCard } from "../ledger/owner-queries";
import { getChart, getJournal } from "../ledger/queries";
import { periodKey } from "../periods/calendar";
import { resolveBusinessPeriod, type PeriodContext } from "../periods/queries";
import { quarterDays } from "../quarter/calc";
import { getSmallBook } from "../quarter/queries";
import { getGeneralLedger } from "../reports/general-ledger";
import { atkVatBook, balanceSheetRows, generalLedgerRows, incomeStatementRows, journalRows, smallBookRows, trialBalanceRows, vatBookRows } from "./books";
import { amount, atkDate, csvResponse, downloadResponse, text, toCsv } from "./csv";
import { getVatBook } from "./queries";
import { toXlsx, type Heading } from "./xlsx";

type I18n = Awaited<ReturnType<typeof serverT>>;
// `moneyFrom` is the first column of amounts. All the columns after it are amounts too.
// `excel` is for a file whose Excel layout differs from its CSV (ATK's template).
type Sheet = { rows: string[][]; fileName: string; moneyFrom: number; excel?: { rows: string[][]; moneyFrom: number; heading: Heading } };
type Build = (context: PeriodContext, i18n: I18n) => Promise<Sheet | Response>;

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * The company is the one the user has open (their membership, never a company id from the URL),
 * and RLS checks it again. `?period=2026-10` picks one of that company's months, so the file is
 * the month on the screen; without it, the month the screens show. `?format=xlsx` is the same rows
 * as an Excel file; without it, CSV.
 */
async function exportFile(request: Request, build: Build): Promise<Response> {
  try {
    const query = new URL(request.url).searchParams;
    const format = query.get("format") ?? "csv";
    if (format !== "csv" && format !== "xlsx") return new Response(null, { status: 400 });
    const context = await resolveBusinessPeriod();
    if (context.status === "signedOut") return new Response(null, { status: 401 });
    if (context.status !== "ready") return new Response(null, { status: 404 });
    const companyId = query.get("company");
    if (companyId !== null && companyId !== context.company.id) return new Response(null, { status: 404 });
    const asked = query.get("period");
    const period = asked === null ? context.period : context.periods.find((row) => periodKey(row) === asked);
    if (!period) return new Response(null, { status: 404 });
    const result = await build({ ...context, period }, await serverT());
    if (result instanceof Response) return result;
    const fileName = `${result.fileName}-${periodKey(period)}.${format}`;
    if (format === "csv") return csvResponse(toCsv(result.rows), fileName);
    const excel = result.excel ?? result;
    return downloadResponse(new Uint8Array(toXlsx(result.fileName, excel.rows, excel.moneyFrom, result.excel?.heading)), XLSX_TYPE, fileName);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Could not export", typeof error === "object" && error && "code" in error ? error.code : undefined);
    return new Response(null, { status: 500 });
  }
}

const labels = ({ t }: I18n) => ({
  date: t("export.date"), entryNo: t("export.entryNo"), description: t("export.description"),
  accountCode: t("export.accountCode"), account: t("books.account"), debit: t("books.debit"), credit: t("books.credit"),
  opening: t("export.opening"), closing: t("export.closing"), total: t("books.total"),
});

/**
 * The sales book (?book=sales) or the purchase book (?book=purchases) of a VAT-registered company,
 * for ATK's EDI. A company that isn't VAT-registered files its own books by quarter (#392): the quarter of the month asked for.
 */
export function exportVatBook(request: Request) {
  const book = new URL(request.url).searchParams.get("book");
  if (book !== "sales" && book !== "purchases") return Promise.resolve(new Response(null, { status: 400 }));
  return exportFile(request, async (context, { t }) => {
    if (!context.company.vat_registered) {
      const { quarter, last } = quarterDays(context.period);
      return { rows: smallBookRows(book, await getSmallBook(context, book), last), fileName: `${t(`export.file.${book}`)}-TM${quarter}`, moneyFrom: 4 };
    }
    const rows = vatBookRows(book, await getVatBook(context, book), context.period);
    // The CSV keeps its one heading row. The Excel file has the layout of ATK's own template, one column further for "Nr.".
    return { rows, fileName: t(`export.file.${book}`), moneyFrom: 5, excel: { ...atkVatBook(book, rows), moneyFrom: 6 } };
  });
}

/** Regjistrimet of one month: one row per journal line. */
export function exportJournal(request: Request) {
  return exportFile(request, async (context, i18n) => ({
    rows: journalRows(await getJournal(context), i18n.lang, labels(i18n)),
    fileName: i18n.t("export.file.journal"), moneyFrom: 5,
  }));
}

/** The trial balance at the end of the month, from the precomputed account balances. */
export function exportTrialBalance(request: Request) {
  return exportFile(request, async (context, i18n) => ({
    rows: trialBalanceRows(await getChart(context), i18n.lang, labels(i18n)),
    fileName: i18n.t("export.file.trialBalance"), moneyFrom: 2,
  }));
}

/** Libri i madh of one month: every account with movements, its lines and balances (#353). */
export function exportGeneralLedger(request: Request) {
  return exportFile(request, async (context, i18n) => {
    const book = await getGeneralLedger(context);
    // An entry was posted while the book was read. A second try gives the new month.
    if (!book) return new Response(null, { status: 409 });
    const { t, lang } = i18n;
    return {
      rows: generalLedgerRows(book, lang, { ...labels(i18n), partner: t("export.partner"), running: t("ceo.reports.running") }),
      fileName: t("export.file.generalLedger"), moneyFrom: 6,
    };
  });
}

export function exportAccountCard(request: Request) {
  const code = new URL(request.url).searchParams.get("account");
  return exportFile(request, async (context, { lang, t }) => {
    const { balances } = await getChart(context);
    const account = balances.find((row) => row.code === code);
    if (!account) return new Response(null, { status: 404 });
    const lines = await getOwnerAccountCard(context, account);
    if ((lines.at(-1)?.running ?? account.opening) !== account.closing) return new Response(null, { status: 409 });
    return {
      fileName: t("ceo.reports.cardFile"), moneyFrom: 3,
      rows: [
        [t("export.date"), t("export.entryNo"), t("export.description"), t("books.debit"), t("books.credit"), t("ceo.reports.running")],
        ["", text(account.code), text(lang === "sq" ? account.nameSq : account.nameEn), "", "", ""],
        ["", "", t("export.opening"), "", "", amount(account.opening)],
        ...lines.map((row) => [atkDate(row.entry_date), text(row.entry_no), text(row.description),
          amount(row.debit), amount(row.credit), amount(row.running)]),
        ["", "", t("export.closing"), amount(account.debit), amount(account.credit), amount(account.closing)],
      ],
    };
  });
}

const statementLabels = ({ t }: I18n) => ({
  accountCode: t("export.accountCode"), account: t("books.account"), amount: t("export.statement.amount"),
  totalRevenue: t("export.statement.totalRevenue"), totalExpenses: t("export.statement.totalExpenses"),
  profit: t("export.statement.profit"), totalAssets: t("export.statement.totalAssets"),
  totalLiabilities: t("export.statement.totalLiabilities"), currentProfit: t("export.statement.currentProfit"),
  totalEquity: t("export.statement.totalEquity"), totalLiabilitiesEquity: t("export.statement.totalLiabilitiesEquity"),
});

/** The income statement of the month, from the same figures as the Raportet screen. */
export function exportIncomeStatement(request: Request) {
  return exportFile(request, async (context, i18n) => ({
    rows: incomeStatementRows(profitAndLoss((await getChart(context)).balances), i18n.lang, statementLabels(i18n)),
    fileName: i18n.t("export.file.incomeStatement"), moneyFrom: 2,
  }));
}

/** The balance sheet at the end of the month, from the same figures as the Raportet screen. */
export function exportBalanceSheet(request: Request) {
  return exportFile(request, async (context, i18n) => ({
    rows: balanceSheetRows(balanceSheet((await getChart(context)).balances), i18n.lang, statementLabels(i18n)),
    fileName: i18n.t("export.file.balanceSheet"), moneyFrom: 2,
  }));
}
