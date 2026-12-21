import { PeriodPage } from "@/components/business/data-page";
import { formatDate, serverT } from "@/components/business/i18n";
import { DisabledActions, LinkButton, PageHeader } from "@/components/business/parts";
import { Money } from "@/components/ui";
import { DEMO_PERIOD, getAccountBalances, getAccounts } from "@/lib/demo";
import type { Account } from "@/modules/ledger/figures";
import { getChart } from "@/modules/ledger/queries";
import { periodEnd, type Period } from "@/modules/periods/calendar";
import { classLabelKey, groupByClass } from "./chart-classes";

export function ChartScreen() {
  return <PeriodPage titleKey="nav.chartOfAccounts" render={async (context, { lang, t }) => {
    const { balances } = await getChart(context);
    return <ChartView balances={balances} period={context.period} lang={lang} t={t} canImport={context.role !== "owner"} />;
  }} />;
}

export async function DemoChartScreen({ companyId }: { companyId: string }) {
  const [{ lang, t }, accounts, amounts] = await Promise.all([serverT(), getAccounts(companyId), getAccountBalances(companyId, DEMO_PERIOD)]);
  const closing = new Map(amounts.map((row) => [row.code, row.closing]));
  const balances = accounts.map((account) => ({ ...account, closing: closing.get(account.code) ?? BigInt(0) }));
  return <ChartView balances={balances} period={DEMO_PERIOD} lang={lang} t={t} demo />;
}

function ChartView({ balances, period, lang, t, demo, canImport }: Awaited<ReturnType<typeof serverT>> & {
  balances: (Account & { closing: bigint })[]; period: Period; demo?: boolean; canImport?: boolean;
}) {
  const head = "py-2 font-normal";
  return <>
      <PageHeader title={t("nav.chartOfAccounts")} lede={t("books.coa.lede", { count: balances.length, date: formatDate(periodEnd(period)) })}>
        {canImport && <LinkButton href="/chart-of-accounts/new" variant="primary">{t("books.coa.new")}</LinkButton>}
        {canImport && <LinkButton href="/chart-of-accounts/import">{t("books.coa.import")}</LinkButton>}
        {demo && <DisabledActions labels={[t("books.coa.new"), t("books.coa.import")]} reason={t("business.reason.database")} primary={false} />}
      </PageHeader>
      {!balances.length ? <p className="text-sm text-ink-2">{t("data.noAccounts")}</p> : (
        // One table, a heading row per class. On a phone the debit and credit columns fold into one balance column.
        <table className="w-full text-sm">
          <caption className="sr-only">{t("nav.chartOfAccounts")}</caption>
          <thead className="text-[13px] text-ink-3">
            <tr className="border-b border-rule text-left">
              <th scope="col" className={`${head} w-16 pr-3 sm:w-20`}>{t("ledger.account.code")}</th>
              <th scope="col" className={`${head} pr-3`}>{t("io.col.name")}</th>
              <th scope="col" className={`${head} pl-3 text-right max-sm:hidden`}>{t("books.coa.debit")}</th>
              <th scope="col" className={`${head} pl-3 text-right max-sm:hidden`}>{t("books.coa.credit")}</th>
              <th scope="col" className={`${head} pl-3 text-right sm:hidden`}>{t("books.coa.balance")}</th>
            </tr>
          </thead>
          {groupByClass(balances).map(({ accountClass, accounts }, index) => {
            const key = classLabelKey(accountClass);
            return (
              <tbody key={accountClass}>
                <tr className="border-b border-rule">
                  <th scope="colgroup" colSpan={5} className={`${index ? "pt-8" : "pt-5"} pb-2 text-left text-[15px] font-semibold`}>
                    <span className="mr-3 tabular-nums text-ink-3">{accountClass}</span>
                    {key ? t(key) : t("books.class.other", { class: accountClass })}
                    <span className="ml-2 font-normal tabular-nums text-ink-3">{accounts.length}</span>
                  </th>
                </tr>
                {accounts.map((account) => {
                  const balance = account.closing;
                  const side = balance > BigInt(0) ? "books.dr" : balance < BigInt(0) ? "books.cr" : null;
                  const amount = balance < BigInt(0) ? -balance : balance;
                  return (
                    <tr id={`account-${account.code}`} key={account.code} className="border-b border-rule align-top">
                      <th scope="row" className="py-2 pr-3 text-left font-medium tabular-nums">{account.code}</th>
                      <td className="py-2 pr-3 wrap-anywhere">{demo ? (lang === "sq" ? account.nameSq : account.nameEn) : <a className="text-link underline" href={"/account-card?account=" + encodeURIComponent(account.code)}>{lang === "sq" ? account.nameSq : account.nameEn}</a>}</td>
                      <td className="py-2 pl-3 text-right max-sm:hidden">{side === "books.dr" && <Money value={amount} />}</td>
                      <td className="py-2 pl-3 text-right max-sm:hidden">{side === "books.cr" && <Money value={amount} />}</td>
                      <td className="py-2 pl-3 text-right whitespace-nowrap sm:hidden">
                        {side && <><Money value={amount} /><span className="ml-1 text-xs text-ink-3">{t(side)}</span></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      )}
  </>;
}
