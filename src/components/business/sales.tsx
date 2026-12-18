import { Button } from "@/components/ui";
import { sumCents } from "@/lib/money";
import { overdue, todayInKosovo } from "@/modules/invoices";
import { getSalesInvoices } from "@/modules/invoices/queries";
import { postingContext } from "@/modules/ledger/queries";
import { getPartnerBalances, outstanding } from "@/modules/partners";
import { getReports } from "@/modules/reports";
import { PeriodPage } from "./data-page";
import { monthName } from "./i18n";
import { LedgerOpenAmounts } from "./open-amounts";
import { LinkButton, Note, PageHeader, Section, Tile, Tiles } from "./parts";
import { SalesInvoiceList } from "./sales-invoices";

export function SalesScreen() {
  return <PeriodPage titleKey="nav.sales" render={async (context, { t }) => {
    const [{ pl }, invoices, balances] = await Promise.all([
      getReports(context), getSalesInvoices(context), getPartnerBalances(context),
    ]);
    const rows = outstanding(balances.receivables);
    const today = todayInKosovo();
    const late = overdue(invoices, today);
    return (
      <>
        <PageHeader title={t("nav.sales")} lede={t("business.sales.lede")}>
          <LinkButton href="/partners" variant="ghost">{t("partners.title")}</LinkButton>
          <LinkButton href="/sales/manual">{t("business.sales.manual")}</LinkButton>
          {/* B11: the minimal invoice form; the owner can't post, so the button says why. */}
          {context.role === "owner"
            ? <Button disabledReason={t("ledger.plain.noRole")}>{t("business.sales.issue")}</Button>
            : <LinkButton href="/sales/issue" variant="primary">{t("business.sales.issue")}</LinkButton>}
        </PageHeader>
        <Tiles>
          <Tile label={t("business.sales.month", { month: monthName(t, context.period) })} value={pl.revenue.total} sub={t("data.bookRevenue")} />
          <Tile label={t("business.sales.owed")} value={rows && sumCents(rows.map((row) => row.amountOpen))}
            sub={rows ? t("business.sales.customers", { count: rows.length }) : t("data.unavailable")} />
          <Tile label={t("business.sales.late")} value={late.amount} sub={t("business.sales.customers", { count: late.customers })} />
        </Tiles>
        <Section title={t("business.sales.owed")} count={rows?.length}>
          <LedgerOpenAmounts rows={rows} empty={t("business.owed.none")} t={t} linked />
          {balances.unattributed && <Note>{t("data.unattributed")}</Note>}
        </Section>
        <Section title={t("business.sales.issued")} count={invoices.length}>
          <SalesInvoiceList invoices={invoices} companyId={context.company.id} role={context.role}
            posting={postingContext(context.periods, today)} t={t} />
        </Section>
      </>
    );
  }} />;
}
