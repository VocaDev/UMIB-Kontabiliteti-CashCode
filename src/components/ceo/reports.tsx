import { formatMoney } from "../../lib/money";
import { periodEnd } from "../../modules/periods/calendar";
import { getReports } from "../../modules/reports/queries";
import { PeriodPage } from "../business/data-page";
import { ExportLink } from "../business/export-link";
import { formatDate, monthName } from "../business/i18n";
import { AccountLines, Disclosure, Eur, List, PageHeader, Row, Section } from "../business/parts";
import { PdfButton } from "../business/pdf-export";
import { AccountCard, TrialBalance } from "./account-reports";
import { OwnerPdfStatus } from "./pdf-status";

const tabs = ["income", "balance", "trial", "card"] as const;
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
    const statements = {
      income: { title: t("business.reports.profitTitle", { month: monthName(t, period) }), rows: profitRows,
        path: "/api/export/income-statement", download: t("export.incomeStatementExcel") },
      balance: { title: t("business.reports.balanceTitle", { date: formatDate(periodEnd(period)) }), rows: balanceRows,
        path: "/api/export/balance-sheet", download: t("export.balanceSheetExcel") },
    } as const;
    const statement = selected === "income" || selected === "balance" ? statements[selected] : undefined;
    const status = await OwnerPdfStatus({ context, jobId: pdf, t });
    return <>
      <PageHeader title={t("nav.reports")} lede={t("business.reports.lede")}>
        <PdfButton kind="reports" target={period.id} back="/reports" label={t("export.pdf.reports")} />
      </PageHeader>
      <nav aria-label={t("ceo.reports.tabs")} className="mb-4 flex flex-wrap gap-2">
        {tabs.map((tab) => <a href={href(tab, accountCode)} key={tab} aria-current={selected === tab ? "page" : undefined}
          className="rounded-(--r) px-3 py-2 text-sm font-medium text-link underline aria-[current=page]:bg-soft aria-[current=page]:text-ink">
          {t(`ceo.reports.${tab}`)}
        </a>)}
      </nav>
      {status}
      {selected === "trial" && <TrialBalance {...{ context, chart, lang, t }} accountHref={(code) => href("card", code)} />}
      {selected === "card" && await AccountCard({ context, chart, lang, t, accountCode, pdf })}
      {statement && <Section title={statement.title}>
          {!chart.hasMovements && <p className="mb-3 text-ink-2">{t("data.noBalances")}</p>}
          <List>{statement.rows.map(({ label, amount, details }) => (
            <Row key={label} aside={<Eur value={amount} />}>
              <p className="font-medium">{label}</p>
              <Disclosure label={t("business.explain")}>{details}</Disclosure>
            </Row>
          ))}</List>
          <p className="mt-3"><ExportLink path={statement.path} params={{ format: "xlsx" }} period={period}>{statement.download}</ExportLink></p>
        </Section>}
    </>;
  }} />;
}
