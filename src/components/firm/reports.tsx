// Raportet, for the accountant: the trial balance, the profit and loss and the balance sheet,
// with account codes and debit and credit.
import { formatDate, monthName, serverT, type T } from "@/components/business/i18n";
import { AccountLines, Eur, List, Note, PageHeader, Row, Section } from "@/components/business/parts";
import { Button, Money, StatusTag } from "@/components/ui";
import { DEMO_PERIOD as PERIOD, balanceSheet, getAccountBalances, getBalanceSheet, getProfitAndLoss, periodEnd, profitAndLoss } from "@/lib/demo";
import { sumCents } from "@/lib/money";
import { getAccountBalances as getRealBalances, getAccounts as getRealAccounts, today } from "@/modules/ledger";

const ZERO = BigInt(0);

function TrialBalance({ rows, lang, t }: { rows: Awaited<ReturnType<typeof getAccountBalances>>; lang: "sq" | "en"; t: T }) {
  const used = rows.filter((r) => r.debit !== ZERO || r.credit !== ZERO || r.closing !== ZERO);
  const debit = sumCents(used.map((r) => r.debit));
  const credit = sumCents(used.map((r) => r.credit));
  return (
    <>
      <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-ink-2">
        {debit === credit ? <StatusTag tone="ok">{t("firm.reports.balanced")}</StatusTag> : <StatusTag tone="bad">{t("firm.reports.unbalanced")}</StatusTag>}
        {t("firm.reports.trialNote")}
      </p>
      <table className="w-full table-fixed text-[13px] sm:text-sm">
        <caption className="sr-only">{t("firm.reports.trial")}</caption>
        <thead>
          <tr className="text-xs text-ink-2">
            <th scope="col" className="w-2/5 pb-1 text-left font-medium">
              {t("books.account")}
            </th>
            <th scope="col" className="pb-1 text-right font-medium">
              {t("books.debit")}
            </th>
            <th scope="col" className="pb-1 text-right font-medium">
              {t("books.credit")}
            </th>
            <th scope="col" className="pb-1 text-right font-medium">
              {t("firm.reports.balance")}
            </th>
          </tr>
        </thead>
        <tbody>
          {used.map((row) => (
            <tr key={row.code} className="border-t border-rule align-top">
              <td className="py-1 pr-2 break-words">
                {row.code} {lang === "sq" ? row.nameSq : row.nameEn}
              </td>
              <td className="py-1 text-right">
                <Money value={row.debit || null} />
              </td>
              <td className="py-1 text-right">
                <Money value={row.credit || null} />
              </td>
              <td className="py-1 text-right">
                <Money value={row.closing < ZERO ? -row.closing : row.closing || null} />
                {row.closing !== ZERO && <span className="ml-1 text-xs text-ink-2">{t(row.closing > ZERO ? "books.dr" : "books.cr")}</span>}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-rule-2 font-medium">
            <td className="py-1">{t("books.total")}</td>
            <td className="py-1 text-right">
              <Money value={debit} double />
            </td>
            <td className="py-1 text-right">
              <Money value={credit} double />
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </>
  );
}

// real is the id of the company in the database (#117): then everything is added up from its account balances, to date.
export async function ReportsScreen({ companyId, real }: { companyId: string; real?: string }) {
  const { lang, t } = await serverT();
  const realBalances = real ? await getRealBalances(real, await getRealAccounts(real)) : null;
  const [balances, pl, balance] = realBalances
    ? [realBalances, profitAndLoss(realBalances), balanceSheet(realBalances)]
    : await Promise.all([getAccountBalances(companyId, PERIOD), getProfitAndLoss(companyId, PERIOD), getBalanceSheet(companyId, PERIOD)]);
  const end = formatDate(real ? today() : periodEnd(PERIOD));
  const month = real ? t("ledger.toDate") : monthName(t, PERIOD);
  const total = (label: string, value: bigint, strong = false) => (
    <Row aside={<Eur value={value} className={strong ? "font-semibold" : ""} />}>
      <span className={strong ? "font-semibold" : "font-medium"}>{label}</span>
    </Row>
  );

  return (
    <>
      <PageHeader title={t("nav.reports")} lede={t("firm.reports.lede", { month })}>
        <Button disabledReason={t("business.reason.statements")}>{t("business.reports.official")}</Button>
      </PageHeader>

      <Section title={t("firm.reports.trialTitle", { date: end })}>
        <TrialBalance rows={balances} lang={lang} t={t} />
      </Section>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title={t("firm.reports.pl", { month })}>
          <List>
            {total(t("business.figures.revenue"), pl.revenue.total)}
            <li className="p-4 text-sm">
              <AccountLines lines={pl.revenue.lines} lang={lang} />
            </li>
            {total(t("business.figures.expenses"), pl.expenses.total)}
            <li className="p-4 text-sm">
              <AccountLines lines={pl.expenses.lines} lang={lang} />
            </li>
            {total(t("business.figures.profit"), pl.profit, true)}
          </List>
        </Section>

        <Section title={t("firm.reports.bs", { date: end })}>
          <List>
            {total(t("firm.reports.assets"), balance.assets.total)}
            <li className="p-4 text-sm">
              <AccountLines lines={balance.assets.lines} lang={lang} />
            </li>
            {total(t("firm.reports.liabilities"), balance.liabilities.total)}
            <li className="p-4 text-sm">
              <AccountLines lines={balance.liabilities.lines} lang={lang} />
            </li>
            {total(t("firm.reports.equity"), balance.equity.total)}
            {total(t("firm.reports.profitToDate"), balance.currentProfit)}
          </List>
        </Section>
      </div>
      <Note>{t("firm.reports.note")}</Note>
    </>
  );
}
