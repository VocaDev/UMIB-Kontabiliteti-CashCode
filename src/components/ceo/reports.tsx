import { formatMoney } from "../../lib/money";
import { periodEnd } from "../../modules/periods/calendar";
import { getMonthReports } from "../../modules/periods/owner-queries";
import { getReports } from "../../modules/reports/queries";
import { PeriodPage } from "../business/data-page";
import { ExportLink } from "../business/export-link";
import { GeneralLedger } from "../business/general-ledger";
import { formatDate, monthName } from "../business/i18n";
import { AccountLines, Disclosure, Eur, LinkButton, List, PageHeader, Row, Section, Tile, Tiles } from "../business/parts";
import { PdfButton } from "../business/pdf-export";
import { AccountCard, TrialBalance } from "./account-reports";
import { MonthReports } from "./month-reports";
import { OwnerPdfStatus } from "./pdf-status";
import { TabNav } from "./tab-nav";

const tabs = ["income", "balance", "trial", "ledger", "card", "sent"] as const;
type Tab = (typeof tabs)[number];

export function OwnerReportsScreen({ tab, accountCode, pdf }: { tab?: string; accountCode?: string; pdf?: string } = {}) {
  const selected = tabs.find((key) => tab === key) ?? "income";
  const href = (tab: Tab, code?: string) => {
    const query = new URLSearchParams({ tab });
    if (tab === "card" && code) query.set("account", code);
    if (pdf) query.set("pdf", pdf);
    return `/reports?${query}`;
  };
  return <PeriodPage titleKey="nav.reports" render={async (context, { lang, t }) => {
    const navigation = <div className="mb-3 text-sm font-medium">
      <TabNav label={t("ceo.reports.tabs")} items={tabs.map((key) => ({
        href: href(key, accountCode), label: t(`ceo.reports.${key}`), current: selected === key ? "page" : undefined,
      }))} />
    </div>;
    if (selected === "sent") return <>
      <PageHeader title={t("nav.reports")} />
      {navigation}
      <Section title={t("ceo.reports.sentTitle")}><MonthReports reports={await getMonthReports(context)} t={t} /></Section>
    </>;
    const { chart, pl, balance } = await getReports(context);
    const { period } = context;
    const profitRows = [
      { label: t("business.figures.revenue"), amount: pl.revenue.total, details: <AccountLines lines={pl.revenue.lines} lang={lang} /> },
      { label: t("business.figures.expenses"), amount: pl.expenses.total, details: <AccountLines lines={pl.expenses.lines} lang={lang} /> },
    ];
    const balanceRows = [
      { label: t("business.reports.have"), amount: balance.assets.total, details: <AccountLines lines={balance.assets.lines} lang={lang} /> },
      { label: t("business.reports.owe"), amount: balance.liabilities.total, details: <AccountLines lines={balance.liabilities.lines} lang={lang} /> },
    ];
    const statements = {
      income: { title: t("business.reports.profitTitle", { month: monthName(t, period) }), rows: profitRows,
        total: { label: t("business.figures.profit"), amount: pl.profit, details: t("business.reports.profitExplain") },
        path: "/api/export/income-statement", download: t("export.incomeStatementExcel") },
      balance: { title: t("business.reports.balanceTitle", { date: formatDate(periodEnd(period)) }), rows: balanceRows,
        total: { label: t("business.reports.net"), amount: balance.netWorth, details: t("business.reports.netExplain", {
          equity: formatMoney(balance.equity.total), profit: formatMoney(balance.currentProfit),
        }) },
        path: "/api/export/balance-sheet", download: t("export.balanceSheetExcel") },
    } as const;
    const statement = selected === "income" || selected === "balance" ? statements[selected] : undefined;
    const status = await OwnerPdfStatus({ context, jobId: pdf, t });
    return <>
      <div className="[&>header]:mb-2">
        <PageHeader title={t("nav.reports")} lede={t("business.reports.lede")}>
          <LinkButton href="/reports/official">{t("business.reports.official")}</LinkButton>
          <PdfButton primary kind="reports" target={period.id} back="/reports" label={t("export.pdf.reports")} />
        </PageHeader>
      </div>
      {status}
      {navigation}
      {selected === "trial" && <TrialBalance {...{ context, chart, lang, t }} accountHref={(code) => href("card", code)} />}
      {selected === "ledger" && <GeneralLedger {...{ context, chart, lang, t }} entryLinks="verification" />}
      {selected === "card" && await AccountCard({ context, chart, lang, t, accountCode, pdf })}
      {statement && <>
        <Tiles>
          {[statement.total, ...statement.rows].map(({ label, amount }) => <Tile key={label} label={label} value={amount} />)}
        </Tiles>
        <Section title={statement.title}>
          {chart.hasMovements ? <List>{[...statement.rows, statement.total].map((row) => {
            const weight = row === statement.total ? "font-semibold" : "font-medium";
            return <Row key={row.label} aside={<Eur value={row.amount} className={weight} />}>
              <p className={weight}>{row.label}</p>
              <Disclosure label={t("business.explain")}>{row.details}</Disclosure>
            </Row>;
          })}</List> : <p className="text-sm text-ink-2">{t("data.noBalances")}</p>}
          <div className="mt-3"><ExportLink path={statement.path} params={{ format: "xlsx" }} period={period}>{statement.download}</ExportLink></div>
        </Section>
      </>}
    </>;
  }} />;
}
