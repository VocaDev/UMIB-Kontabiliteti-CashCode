// Regjistrimet, in the accountant view: the real double-entry books under the owner's screens. Storno (a reversing entry) is the only action.
import { formatDate, monthName, type serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { Money } from "@/components/ui";
import type { Period } from "@/modules/periods/calendar";
import type { Role } from "@/modules/ledger/storno";
import { getJournal } from "@/modules/ledger/queries";
import { PeriodPage } from "@/components/business/data-page";
import { ExportLink } from "@/components/business/export-link";
import { JournalRow } from "./journal-row";
import { StornoControl, StornoRefs } from "./storno-control";

/** The columns of the heading line and of every entry. The last one is kept free for "Storno". */
const JOURNAL_COLUMNS = "lg:grid-cols-[8.5rem_6rem_minmax(0,1fr)_7.5rem_7.5rem] lg:gap-x-4 lg:pl-10 lg:pr-32";

type Entry = Awaited<ReturnType<typeof getJournal>>[number];

// Today in Kosovo, the default date of a Storno when the entry's own month is sealed. Taken here, on the server, like the period.
const todayInKosovo = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" }).format(new Date());

export function JournalScreen() {
  return <PeriodPage titleKey="nav.journal" render={async (context, { lang, t }) => {
    return <JournalView entries={await getJournal(context)} period={context.period} lang={lang} t={t} role={context.role} today={todayInKosovo()} monthOpen={context.period.status === "open"} />;
  }} />;
}

export function JournalView({ entries, period, lang, t, role, today, monthOpen, readOnly }: Awaited<ReturnType<typeof serverT>> & {
  entries: Entry[]; period: Period; readOnly?: boolean; role?: Role; today?: string; monthOpen?: boolean;
}) {
  // A Storno links to its other half only when that entry is on this page (the other half can be in another month).
  const onPage = new Set(entries.map((entry) => entry.id));
  const link = (ref: { id: string; entryNo: string | null } | null) => (ref ? { ...ref, onPage: onPage.has(ref.id) } : null);
  return (
      <>
        <PageHeader title={t("nav.journal")} lede={t("books.journal.lede", { month: monthName(t, period) })}>
          {!readOnly && role && role !== "owner" && <LinkButton href="/journal/new" variant="primary">{t("books.journal.new")}</LinkButton>}
          {!readOnly && <ExportLink path="/api/export/journal" period={period} label={t("export.journalLabel", { month: monthName(t, period) })}>
            {t("export.journal")}
          </ExportLink>}
          {!readOnly && <ExportLink path="/api/export/journal" params={{ format: "xlsx" }} period={period} label={t("export.journalExcelLabel", { month: monthName(t, period) })}>
            {t("export.journalExcel")}
          </ExportLink>}
        </PageHeader>
        <p className="mb-2 text-sm text-ink-2">{t("books.journal.count", { count: entries.length })}</p>

        {entries.length ? (
          <div className="rounded-(--r-lg) border border-rule-2">
            <div aria-hidden className={`hidden min-h-[34px] rounded-t-(--r-lg) border-b border-rule-2 bg-head py-1.5 text-[13px] font-medium text-ink-2 lg:grid ${JOURNAL_COLUMNS}`}>
              <span>{t("reports.ledger.number")}</span><span>{t("export.date")}</span><span>{t("export.description")}</span>
              <span className="text-right">{t("books.debit")}</span><span className="text-right">{t("books.credit")}</span>
            </div>
            <ul className="divide-y divide-rule">
              {entries.map((entry) => {
                const storno = role && today ? { role, date: monthOpen ? entry.entry_date : today, entry: {
                  id: entry.id, entryNo: entry.entry_no, source: entry.source,
                  reversedBy: link(entry.reversedBy), reversalOf: link(entry.reversalOf),
                } } : null;
                const codes = [...new Set(entry.lines.map((line) => line.account.code))].join(" · ");
                return (
                  <JournalRow key={entry.id} id={`entry-${entry.id}`} columns={JOURNAL_COLUMNS}
                    aside={storno && <StornoControl {...storno} />}
                    under={storno && <StornoRefs entry={storno.entry} />}
                    summary={<>
                      <span className="shrink-0 font-medium">{entry.entry_no}</span>
                      <span className="shrink-0 text-ink-2 tabular-nums">{formatDate(entry.entry_date)}</span>
                      <span className="min-w-0 max-lg:order-1 max-lg:basis-full">
                        <span className="block wrap-anywhere">{entry.description}</span>
                        <span className="block text-[13px] text-ink-3 tabular-nums max-lg:hidden">{codes}</span>
                      </span>
                      <span className="ml-auto text-right"><Money value={entry.totalDebit} /></span>
                      <span className="text-right max-lg:hidden"><Money value={entry.totalCredit} /></span>
                    </>}>
                    <table className="w-full table-fixed text-xs sm:text-sm lg:max-w-3xl">
                      <caption className="sr-only">{entry.entry_no}</caption>
                      <thead>
                        <tr className="text-[13px] text-ink-3">
                          <th scope="col" className="w-2/5 pb-1 text-left font-medium sm:w-1/2">{t("books.account")}</th>
                          <th scope="col" className="pb-1 text-right font-medium">{t("books.debit")}</th>
                          <th scope="col" className="pb-1 text-right font-medium">{t("books.credit")}</th>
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
                  </JournalRow>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="text-ink-2">{t("books.journal.none")}</p>
        )}
      </>
  );
}
