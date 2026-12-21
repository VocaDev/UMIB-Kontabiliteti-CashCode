// Libri i madh on Raportet (#353), for the own business, the open client and the CEO (read only): the
// accounts with movements in the month, folded, with the totals the trial balance has. No line is read here,
// so a month with thousands of lines opens as fast as an empty one; LedgerAccount reads them on unfold.
// Relative imports, so the CEO's screens and vitest can load this file.
import { fromCents } from "../../lib/money";
import type { Chart } from "../../modules/ledger/queries";
import { periodKey } from "../../modules/periods/calendar";
import type { PeriodContext } from "../../modules/periods/queries";
import { movedAccounts } from "../../modules/reports/general-ledger";
import type { Lang } from "../shell/messages";
import { ExportLink } from "./export-link";
import { monthName, type T } from "./i18n";
import { LedgerAccount, type EntryLinks } from "./ledger-account";
import { Section } from "./parts";

// The columns of the folded accounts on a wide screen. Passed on as a prop: a server component can't read a
// constant out of a client file. 8.5rem and the gap are the 9.25rem of the amounts in LinesTable.
const COLUMNS = "xl:grid-cols-[minmax(0,1fr)_repeat(4,8.5rem)] xl:gap-x-3";

export function GeneralLedger({ context: { company, period }, chart, lang, t, entryLinks }: {
  context: PeriodContext; chart: Chart; lang: Lang; t: T; entryLinks: EntryLinks;
}) {
  const accounts = movedAccounts(chart);
  const month = monthName(t, period);
  return (
    <Section title={t("ceo.reports.ledger")}>
      {accounts.length === 0 ? <p className="text-sm text-ink-2">{t("reports.ledger.none", { month })}</p> : <>
        <p className="mb-3 max-w-[90ch] text-sm text-ink-2">{t("reports.ledger.lede", { month })} {t("reports.ledger.sign")}</p>
        <div className="overflow-hidden rounded-(--r-lg) border border-rule-2">
          {/* The names of the columns on a wide screen. Each account says them again for a screen reader. */}
          <div aria-hidden className={`hidden border-b border-rule-2 bg-head px-4 py-1.5 text-[13px] font-medium text-ink-2 xl:grid ${COLUMNS}`}>
            <span className="pl-6">{t("books.account")}</span>
            <span className="text-right">{t("reports.ledger.opening")}</span>
            <span className="text-right">{t("books.debit")}</span>
            <span className="text-right">{t("books.credit")}</span>
            <span className="text-right">{t("reports.ledger.closing")}</span>
          </div>
          <ul className="divide-y divide-rule">
            {accounts.map((account) => (
              <LedgerAccount
                // New figures or another month start the account afresh, folded and with no lines.
                key={[company.id, period.id, account.id, account.opening, account.debit, account.credit].join()}
                companyId={company.id} period={periodKey(period)} accountId={account.id} entryLinks={entryLinks} columns={COLUMNS}
                name={`${account.code} · ${lang === "sq" ? account.nameSq : account.nameEn}`}
                figures={{
                  opening: fromCents(account.opening), debit: fromCents(account.debit),
                  credit: fromCents(account.credit), closing: fromCents(account.closing),
                }}
              />
            ))}
          </ul>
        </div>
        <div className="mt-3">
          <ExportLink path="/api/export/general-ledger" params={{ format: "xlsx" }} period={period}>{t("export.generalLedgerExcel")}</ExportLink>
        </div>
      </>}
    </Section>
  );
}
