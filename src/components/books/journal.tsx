// Regjistrimet, in the accountant view: the real double-entry books under the owner's screens. Storno (a reversing entry) is the only action.
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { Button, Money, StatusTag } from "@/components/ui";
import { DEMO_PERIOD, getAccounts, getJournal as getDemoJournal } from "@/lib/demo";
import type { Period } from "@/modules/periods/calendar";
import type { Role } from "@/modules/ledger/storno";
import { getJournal } from "@/modules/ledger/queries";
import { PeriodPage } from "@/components/business/data-page";
import { ExportLink } from "@/components/business/export-link";
import { StornoControl } from "./storno-control";

type Entry = Awaited<ReturnType<typeof getJournal>>[number];

// Today in Kosovo, the default date of a Storno. Taken here, on the server, like the period.
const todayInKosovo = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date());

export function JournalScreen() {
  return <PeriodPage titleKey="nav.journal" render={async (context, { lang, t }) => {
    return <JournalView entries={await getJournal(context)} period={context.period} lang={lang} t={t} role={context.role} today={todayInKosovo()} />;
  }} />;
}

export async function DemoJournalScreen({ companyId }: { companyId: string }) {
  const [{ lang, t }, journal, chart] = await Promise.all([serverT(), getDemoJournal(companyId, DEMO_PERIOD), getAccounts(companyId)]);
  const accounts = new Map(chart.map((a) => [a.code, a]));
  const entries: Entry[] = journal.map((entry) => ({ ...entry, source: "manual", reversal_of: null, reversedBy: null, reversalOf: null, entry_no: entry.entryNo, entry_date: entry.entryDate,
    lines: entry.lines.map((line) => {
      const account = accounts.get(line.accountCode);
      return { ...line, account: { code: line.accountCode, name_sq: account?.nameSq ?? "", name_en: account?.nameEn ?? null } };
    }),
  }));
  return <JournalView entries={entries} period={DEMO_PERIOD} lang={lang} t={t} demo />;
}

export function JournalView({ entries, period, lang, t, demo, role, today, readOnly }: Awaited<ReturnType<typeof serverT>> & {
  entries: Entry[]; period: Period; demo?: boolean; readOnly?: boolean; role?: Role; today?: string;
}) {
  // A Storno links to its other half only when that entry is on this page (the other half can be in another month).
  const onPage = new Set(entries.map((entry) => entry.id));
  const link = (ref: { id: string; entryNo: string | null } | null) => (ref ? { ...ref, onPage: onPage.has(ref.id) } : null);
  return (
      <>
        <PageHeader title={t("nav.journal")} lede={t("books.journal.lede", { month: monthName(t, period) })}>
          {demo && <Button disabledReason={t("business.reason.database")}>{t("books.journal.new")}</Button>}
          {!readOnly && role && role !== "owner" && <LinkButton href="/journal/new" variant="primary">{t("books.journal.new")}</LinkButton>}
          {!demo && !readOnly && <ExportLink path="/api/export/journal" period={period} label={t("export.journalLabel", { month: monthName(t, period) })}>
            {t("export.journal")}
          </ExportLink>}
          {!demo && !readOnly && <ExportLink path="/api/export/journal" params={{ format: "xlsx" }} period={period} label={t("export.journalExcelLabel", { month: monthName(t, period) })}>
            {t("export.journalExcel")}
          </ExportLink>}
        </PageHeader>
        <p className="mb-4 text-sm text-ink-2">{t("books.journal.count", { count: entries.length })}</p>

        {entries.length ? (
          <ul className="flex flex-col gap-3">
            {entries.map((entry) => (
              <li key={entry.id} id={`entry-${entry.id}`} className="rounded-(--r-lg) border border-rule p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{entry.entry_no}</span>
                  <span className="text-sm text-ink-2">{formatDate(entry.entry_date)}</span>
                  <StatusTag tone="ok">{t("books.journal.posted")}</StatusTag>
                  {role && today && <StornoControl role={role} today={today} entry={{
                    id: entry.id, entryNo: entry.entry_no, source: entry.source,
                    reversedBy: link(entry.reversedBy), reversalOf: link(entry.reversalOf),
                  }} />}
                </div>
                <p className="mt-1 text-sm wrap-anywhere text-ink-2">{entry.description}</p>
                <table className="mt-3 w-full table-fixed text-xs sm:text-sm">
                  <caption className="sr-only">{entry.entry_no}</caption>
                  <thead>
                    <tr className="text-xs text-ink-2">
                      <th scope="col" className="w-2/5 sm:w-1/2 pb-1 text-left font-medium">
                        {t("books.account")}
                      </th>
                      <th scope="col" className="pb-1 text-right font-medium">
                        {t("books.debit")}
                      </th>
                      <th scope="col" className="pb-1 text-right font-medium">
                        {t("books.credit")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {entry.lines.map((line) => (
                      <tr key={line.lineNo} className="border-t border-rule align-top">
                        <td className="py-1 pr-2 wrap-anywhere">
                          {line.account.code} {lang === "sq" ? line.account.name_sq : line.account.name_en ?? line.account.name_sq}
                        </td>
                        <td className="py-1 text-right">
                          <Money className="whitespace-normal! wrap-anywhere" value={line.debit > BigInt(0) ? line.debit : null} />
                        </td>
                        <td className="py-1 text-right">
                          <Money className="whitespace-normal! wrap-anywhere" value={line.credit > BigInt(0) ? line.credit : null} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-rule-2 font-medium">
                      <td className="py-1">{t("books.total")}</td>
                      <td className="py-1 text-right">
                        <Money className="whitespace-normal! wrap-anywhere" value={entry.totalDebit} double />
                      </td>
                      <td className="py-1 text-right">
                        <Money className="whitespace-normal! wrap-anywhere" value={entry.totalCredit} double />
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">{t("books.journal.none")}</p>
        )}
      </>
  );
}

