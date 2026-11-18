// Regjistrimet, in the accountant view: the real double-entry books under the owner's screens. Read only.
import { formatDate, monthName, serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { Button, Money, StatusTag } from "@/components/ui";
import { DEMO_COMPANY_ID, DEMO_PERIOD as PERIOD, getAccounts, getJournal } from "@/lib/demo";
import { getAccounts as getRealAccounts, getJournal as getRealJournal } from "@/modules/ledger";

// real is the id of the company in the database (#117): then the journal is read from there, newest first.
export async function JournalScreen({ companyId = DEMO_COMPANY_ID, real }: { companyId?: string; real?: string }) {
  const { lang, t } = await serverT();
  const realAccounts = real ? await getRealAccounts(real) : null;
  const accounts = realAccounts ?? (await getAccounts(companyId));
  const entries = realAccounts ? await getRealJournal(real!, realAccounts) : await getJournal(companyId, PERIOD);
  const accountName = (code: string) => {
    const account = accounts.find((a) => a.code === code);
    return account ? (lang === "sq" ? account.nameSq : account.nameEn) : "";
  };

  return (
    <>
      {/* No single-letter shortcut (such as "N" for a new entry) in the owner's view: plan 2.6. */}
      <PageHeader title={t("nav.journal")} lede={real ? t("ledger.journal.lede") : t("books.journal.lede", { month: monthName(t, PERIOD) })}>
        {real ? <LinkButton href="/journal/new">{t("books.journal.new")}</LinkButton> : <Button disabledReason={t("business.reason.database")}>{t("books.journal.new")}</Button>}
      </PageHeader>
      <p className="mb-4 text-sm text-ink-2">{t("books.journal.count", { count: entries.length })}</p>

      {entries.length ? (
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-(--r-lg) border border-rule p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium">{entry.entryNo}</span>
                <span className="text-sm text-ink-2">{formatDate(entry.entryDate)}</span>
                <StatusTag tone="ok">{t("books.journal.posted")}</StatusTag>
              </div>
              <p className="mt-1 text-sm break-words text-ink-2">{entry.description}</p>
              <table className="mt-3 w-full table-fixed text-sm">
                <caption className="sr-only">{entry.entryNo}</caption>
                <thead>
                  <tr className="text-xs text-ink-2">
                    <th scope="col" className="w-1/2 pb-1 text-left font-medium">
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
                      <td className="py-1 pr-2 break-words">
                        {line.accountCode} {accountName(line.accountCode)}
                      </td>
                      <td className="py-1 text-right">
                        <Money value={line.debit > BigInt(0) ? line.debit : null} />
                      </td>
                      <td className="py-1 text-right">
                        <Money value={line.credit > BigInt(0) ? line.credit : null} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-rule-2 font-medium">
                    <td className="py-1">{t("books.total")}</td>
                    <td className="py-1 text-right">
                      <Money value={entry.totalDebit} double />
                    </td>
                    <td className="py-1 text-right">
                      <Money value={entry.totalCredit} double />
                    </td>
                  </tr>
                </tfoot>
              </table>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-2">{t(real ? "ledger.journal.none" : "books.journal.none")}</p>
      )}
    </>
  );
}
