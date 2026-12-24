// Raportet: a plain profit and loss and a plain balance, with "Shpjego" on every number, then Libri i madh (#353).
import type { ReactNode } from "react";
import { getReports } from "@/modules/reports";
import { periodEnd } from "@/modules/periods/calendar";
import { getMonthReports } from "../../modules/periods/owner-queries";
import { MonthReports } from "../ceo/month-reports";
import { PeriodPage } from "./data-page";
import { ExportLink } from "./export-link";
import { GeneralLedger } from "./general-ledger";
import { PdfButton, PdfStatus } from "./pdf-export";
import { formatMoney } from "@/lib/money";
import { formatDate, monthName } from "./i18n";
import { AccountLines, Disclosure, Eur, LinkButton, List, PageHeader, Row, Section } from "./parts";

function Figure({ label, value, explain, total }: { label: string; value: bigint; explain: ReactNode; total?: boolean }) {
  return (
    <Row aside={<Eur value={value} className={total ? "font-semibold" : ""} />}>
      <span className={`block ${total ? "font-semibold" : "font-medium"}`}>{label}</span>
      {explain}
    </Row>
  );
}

/** `official`: where "Pasqyrat zyrtare" is in the accountant's mode (#238). Without it, the page is an own business's. */
export function ReportsScreen({ pdf, official }: { pdf?: string; official?: string } = {}) {
  return <PeriodPage titleKey="nav.reports" render={async (context, { lang, t }) => {
    const [{ chart, pl, balance }, sent] = await Promise.all([
      getReports(context),
      // What an invited accountant sent for a sealed month (#330).
      official || context.role === "accountant" ? [] : getMonthReports(context),
    ]);
    const { period } = context;
    const explain = (children: ReactNode) => <Disclosure label={t("business.explain")}>{children}</Disclosure>;

    return (
      <>
        <PageHeader title={t("nav.reports")} lede={t("business.reports.lede")}>
          <LinkButton href={official ?? "/business-reports/official"}>{t("business.reports.official")}</LinkButton>
          <ExportLink path="/api/export/trial-balance" period={period}>{t("export.trialBalance")}</ExportLink>
          <ExportLink path="/api/export/trial-balance" params={{ format: "xlsx" }} period={period}>{t("export.trialBalanceExcel")}</ExportLink>
          <PdfButton kind="reports" target={period.id} back="/business-reports" label={t("export.pdf.reports")} primary />
        </PageHeader>
        <PdfStatus context={context} jobId={pdf} back="/business-reports" t={t} />

        {sent.length > 0 && <Section title={t("ceo.reports.sentTitle")}><MonthReports reports={sent} t={t} /></Section>}
        {!chart.hasMovements && <p className="text-ink-2">{t("data.noBalances")}</p>}
        <div className="grid gap-x-8 lg:grid-cols-2">
          <Section title={t("business.reports.profitTitle", { month: monthName(t, period) })}>
            <List>
              <Figure label={t("business.figures.revenue")} value={pl.revenue.total} explain={explain(<AccountLines lines={pl.revenue.lines} lang={lang} />)} />
              <Figure label={t("business.figures.expenses")} value={pl.expenses.total} explain={explain(<AccountLines lines={pl.expenses.lines} lang={lang} />)} />
              <Figure label={t("business.figures.profit")} value={pl.profit} total explain={explain(t("business.reports.profitExplain"))} />
            </List>
            <p className="mt-3">
              <ExportLink path="/api/export/income-statement" params={{ format: "xlsx" }} period={period}>{t("export.incomeStatementExcel")}</ExportLink>
            </p>
          </Section>

          <Section title={t("business.reports.balanceTitle", { date: formatDate(periodEnd(period)) })}>
            <List>
              <Figure label={t("business.reports.have")} value={balance.assets.total} explain={explain(<AccountLines lines={balance.assets.lines} lang={lang} />)} />
              <Figure label={t("business.reports.owe")} value={balance.liabilities.total} explain={explain(<AccountLines lines={balance.liabilities.lines} lang={lang} />)} />
              <Figure
                label={t("business.reports.net")}
                value={balance.netWorth}
                total
                explain={explain(
                  t("business.reports.netExplain", { equity: formatMoney(balance.equity.total), profit: formatMoney(balance.currentProfit) }),
                )}
              />
            </List>
            <p className="mt-3">
              <ExportLink path="/api/export/balance-sheet" params={{ format: "xlsx" }} period={period}>{t("export.balanceSheetExcel")}</ExportLink>
            </p>
          </Section>
        </div>
        <GeneralLedger context={context} chart={chart} lang={lang} t={t} entryLinks="journal" />
      </>
    );
  }} />;
}
