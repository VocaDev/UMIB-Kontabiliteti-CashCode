import type { MessageKey } from "@/components/shell/messages";
import { PeriodPage } from "@/components/business/data-page";
import { formatDate, serverT } from "@/components/business/i18n";
import { DisabledActions, LinkButton, PageHeader, Section } from "@/components/business/parts";
import { Money } from "@/components/ui";
import { DEMO_PERIOD, getAccountBalances, getAccounts } from "@/lib/demo";
import type { Account, AccountType } from "@/modules/ledger/figures";
import { getChart } from "@/modules/ledger/queries";
import { periodEnd, type Period } from "@/modules/periods/calendar";

const TYPES: [AccountType, MessageKey][] = [
  ["asset", "books.type.asset"],
  ["liability", "books.type.liability"],
  ["equity", "books.type.equity"],
  ["revenue", "books.type.revenue"],
  ["expense", "books.type.expense"],
];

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
  return <>
      <PageHeader title={t("nav.chartOfAccounts")} lede={t("books.coa.lede", { count: balances.length, date: formatDate(periodEnd(period)) })}>
        {canImport && <LinkButton href="/chart-of-accounts/new" variant="primary">{t("books.coa.new")}</LinkButton>}
        {canImport && <LinkButton href="/chart-of-accounts/import">{t("books.coa.import")}</LinkButton>}
        {demo && <DisabledActions labels={[t("books.coa.new"), t("books.coa.import")]} reason={t("business.reason.database")} primary={false} />}
      </PageHeader>
      {!balances.length && <p className="text-ink-2">{t("data.noAccounts")}</p>}
      {TYPES.map(([type, label]) => {
        const accounts = balances.filter((account) => account.type === type);
        if (!accounts.length) return null;
        return (
          <Section key={type} title={t(label)}>
            <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule text-sm">
              {accounts.map((account) => {
                const balance = account.closing;
                const side = balance > BigInt(0) ? "books.dr" : balance < BigInt(0) ? "books.cr" : null;
                return (
                  <li key={account.code} className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-2">
                    <span className="min-w-0 flex-1 basis-48 wrap-anywhere">
                      <span className="font-medium tabular-nums">{account.code}</span> {lang === "sq" ? account.nameSq : account.nameEn}
                    </span>
                    <span className="whitespace-nowrap">
                      <Money value={side ? (balance < BigInt(0) ? -balance : balance) : null} />
                      {side && <span className="ml-1 text-xs text-ink-2">{t(side)}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
  </>;
}
