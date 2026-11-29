// The export routes of src/app/api/export/. Here, in the module, so they are tested like the rest of it.
import { unstable_rethrow } from "next/navigation";
import { serverT } from "../../components/business/i18n";
import { getChart, getJournal } from "../ledger/queries";
import { periodKey } from "../periods/calendar";
import { resolveBusinessPeriod, type PeriodContext } from "../periods/queries";
import { journalRows, trialBalanceRows, vatBookRows } from "./books";
import { csvResponse, toCsv } from "./csv";
import { getVatBook } from "./queries";

type I18n = Awaited<ReturnType<typeof serverT>>;
type Build = (context: PeriodContext, i18n: I18n) => Promise<{ rows: string[][]; fileName: string } | Response>;

/**
 * The company is the one the user has open (their membership, never a company id from the URL),
 * and RLS checks it again. `?period=2026-10` picks one of that company's months, so the file is
 * the month on the screen; without it, the month the screens show.
 */
async function exportCsv(request: Request, build: Build): Promise<Response> {
  try {
    const context = await resolveBusinessPeriod();
    if (context.status === "signedOut") return new Response(null, { status: 401 });
    if (context.status !== "ready") return new Response(null, { status: 404 });
    const asked = new URL(request.url).searchParams.get("period");
    const period = asked === null ? context.period : context.periods.find((row) => periodKey(row) === asked);
    if (!period) return new Response(null, { status: 404 });
    const result = await build({ ...context, period }, await serverT());
    if (result instanceof Response) return result;
    return csvResponse(toCsv(result.rows), `${result.fileName}-${periodKey(period)}.csv`);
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
 * for ATK's EDI. The books of a company that isn't VAT-registered are not built yet.
 */
export function exportVatBook(request: Request) {
  const book = new URL(request.url).searchParams.get("book");
  if (book !== "sales" && book !== "purchases") return Promise.resolve(new Response(null, { status: 400 }));
  return exportCsv(request, async (context, { t }) => {
    if (!context.company.vat_registered) return new Response(null, { status: 404 });
    return { rows: vatBookRows(book, await getVatBook(context, book), context.period), fileName: t(`export.file.${book}`) };
  });
}

/** Regjistrimet of one month: one row per journal line. */
export function exportJournal(request: Request) {
  return exportCsv(request, async (context, i18n) => ({
    rows: journalRows(await getJournal(context), i18n.lang, labels(i18n)), fileName: i18n.t("export.file.journal"),
  }));
}

/** The trial balance at the end of the month, from the precomputed account balances. */
export function exportTrialBalance(request: Request) {
  return exportCsv(request, async (context, i18n) => ({
    rows: trialBalanceRows(await getChart(context), i18n.lang, labels(i18n)), fileName: i18n.t("export.file.trialBalance"),
  }));
}
