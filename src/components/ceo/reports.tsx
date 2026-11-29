import { formatMoney } from "../../lib/money";
import { periodEnd } from "../../modules/periods/calendar";
import { getReports } from "../../modules/reports/queries";
import { PeriodPage } from "../business/data-page";
import { ExportLink } from "../business/export-link";
import { formatDate, monthName } from "../business/i18n";
import { AccountLines, Disclosure, Eur, List, PageHeader, Row, Section } from "../business/parts";

export function OwnerReportsScreen() {
  return <PeriodPage titleKey="nav.reports" render={async (context, { lang, t }) => {
    const { chart, pl, balance } = await getReports(context);
    const { period } = context;
    const profitRows = [
      { label: t("business.figures.revenue"), amount: pl.revenue.total, details: <AccountLines lines={pl.revenue.lines} lang={lang} /> },
      { label: t("business.figures.expenses"), amount: pl.expenses.total, details: <AccountLines lines={pl.expenses.lines} lang={lang} /> },
      { label: t("business.figures.profit"), amount: pl.profit, details: t("business.reports.profitExplain") },
    ];
    const balanceRows = [
      { label: t("business.reports.have"), amount: balance.assets.total, details: <AccountLines lines={balance.assets.lines} lang={lang} /> },
      { label: t("business.reports.owe"), amount: balance.liabilities.total, details: <AccountLines lines={balance.liabilities.lines} lang={lang} /> },
      { label: t("business.reports.net"), amount: balance.netWorth, details: t("business.reports.netExplain", {
        equity: formatMoney(balance.equity.total), profit: formatMoney(balance.currentProfit),
      }) },
    ];
    const reports = [
      { title: t("business.reports.profitTitle", { month: monthName(t, period) }), rows: profitRows,
        path: "/api/export/income-statement", download: t("export.incomeStatementExcel") },
      { title: t("business.reports.balanceTitle", { date: formatDate(periodEnd(period)) }), rows: balanceRows,
        path: "/api/export/balance-sheet", download: t("export.balanceSheetExcel") },
    ] as const;
    return <>
      <PageHeader title={t("nav.reports")} lede={t("business.reports.lede")} />
      {!chart.hasMovements && <p className="text-ink-2">{t("data.noBalances")}</p>}
      <div className="grid gap-x-8 lg:grid-cols-2">
        {reports.map(({ title, rows, path, download }) => <Section key={path} title={title}>
          <List>{rows.map(({ label, amount, details }) => (
            <Row key={label} aside={<Eur value={amount} />}>
              <p className="font-medium">{label}</p>
              <Disclosure label={t("business.explain")}>{details}</Disclosure>
            </Row>
          ))}</List>
          <p className="mt-3"><ExportLink path={path} params={{ format: "xlsx" }} period={period}>{download}</ExportLink></p>
        </Section>)}
      </div>
    </>;
  }} />;
}
