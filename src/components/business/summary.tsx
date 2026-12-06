import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { getBookCash } from "@/modules/bank";
import { getVatDue } from "@/modules/invoices/queries";
import { getAiActivity } from "@/modules/ledger/queries";
import { getPartnerBalances, outstanding, withUnattributed } from "@/modules/partners";
import { periodEnd } from "@/modules/periods/calendar";
import { getReports } from "@/modules/reports";
import { formatMoney } from "@/lib/money";
import { PeriodPage } from "./data-page";
import { formatDate, monthName } from "./i18n";
import { LedgerOpenAmounts, VatRow } from "./open-amounts";
import { List, Note, PageHeader, Row, Section, Tile, Tiles } from "./parts";

export function SummaryScreen() {
  return <PeriodPage titleKey="nav.summary" render={async (context, { t }) => {
    const { company, period } = context;
    const [{ chart, pl }, balances, vat, actions] = await Promise.all([
      getReports(context), getPartnerBalances(context), getVatDue(context), getAiActivity(context),
    ]);
    const cash = await getBookCash(context, chart, true);
    const month = monthName(t, period);
    const end = formatDate(periodEnd(period));
    return (
      <>
        <PageHeader title={t("nav.summary")} lede={t("business.summary.lede", { company: company.name, month })}>
          <Link href="/business-documents" className={buttonClass("primary")}>{t("business.photo")}</Link>
        </PageHeader>
        {!chart.hasMovements && <p className="mb-3 text-ink-2">{t("data.noBalances")}{" "}
          <Link href="/opening-balances" className="font-medium text-link underline">{t("opening.link")}</Link></p>}
        <Tiles>
          <Tile label={t("business.figures.profit")} value={pl.profit} sub={t("data.forMonth", { month })} />
          <Tile label={t("business.figures.revenue")} value={pl.revenue.total} sub={t("data.forMonth", { month })} />
          <Tile label={t("business.figures.expenses")} value={pl.expenses.total} sub={t("data.forMonth", { month })} />
          <Tile label={t("business.figures.cash")} value={cash} sub={t(cash === null ? "data.unavailable" : "business.figures.perBooks", { date: end })} />
        </Tiles>
        <Section title={t("business.summary.attention")}>
          {(vat && vat.amount > BigInt(0)) || period.status === "open" ? (<>
            {vat && vat.amount > BigInt(0) && (
              <Note>
                {t("business.summary.deadline", { date: formatDate(vat.dueDate), month, amount: formatMoney(vat.amount) })}{" "}
                <Link href="/month" className="font-medium text-link underline">{t("business.summary.monthLink")}</Link>
              </Note>
            )}
            {period.status === "open" && <Note tone="warn">{t("business.monthOpen", { month })}</Note>}
          </>) : <p className="text-ink-2">{t("business.summary.allClear")}</p>}
        </Section>
        <div className="grid gap-x-8 lg:grid-cols-2">
          <Section title={t("business.owed.title")}>
            <LedgerOpenAmounts rows={outstanding(balances.receivables)} empty={t("business.owed.none")} t={t} />
          </Section>
          <Section title={t("business.owe.title")}>
            <LedgerOpenAmounts rows={withUnattributed(outstanding(balances.payables), balances.unattributedPayables, t("business.owe.noSupplier"))}
              empty={t("business.owe.none")} t={t}
              extra={<VatRow vat={vat} period={period} t={t} />} hasExtra={!!vat && vat.amount > BigInt(0)} />
          </Section>
        </div>
        <Section title={t("business.ai.title")} count={actions.length}>
          {actions.length ? (
            <List>{actions.map((entry) => <Row key={entry.id}>
              <span className="block font-medium wrap-anywhere">{entry.description}</span>
              <span className="block text-sm text-ink-2">{entry.entry_no} · {formatDate(entry.entry_date)}</span>
            </Row>)}</List>
          ) : <p className="text-ink-2">{t("business.ai.none")}</p>}
        </Section>
        {balances.unattributed && <Note>{t("data.unattributed")}</Note>}
      </>
    );
  }} />;
}
