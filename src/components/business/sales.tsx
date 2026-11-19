import { Button } from "@/components/ui";
import { sumCents } from "@/lib/money";
import { getInvoices } from "@/modules/invoices/queries";
import { getPartnerBalances, outstanding } from "@/modules/partners/queries";
import { getReports } from "@/modules/reports/queries";
import { PeriodPage } from "./data-page";
import { monthName } from "./i18n";
import { LedgerOpenAmounts, PostedInvoices } from "./open-amounts";
import { LinkButton, Note, PageHeader, Section, Tile, Tiles } from "./parts";

export function SalesScreen() {
  return <PeriodPage titleKey="nav.sales" render={async (context, { t }) => {
    const [{ pl }, invoices, balances] = await Promise.all([
      getReports(context), getInvoices(context, "sales"), getPartnerBalances(context),
    ]);
    const rows = outstanding(balances.receivables);
    return (
      <>
        <PageHeader title={t("nav.sales")} lede={t("business.sales.lede")}>
          {context.role === "owner"
            ? <Button disabledReason={t("ledger.error.KX006")}>{t("business.sales.issue")}</Button>
            : <LinkButton href="/sales/new" primary>{t("business.sales.issue")}</LinkButton>}
        </PageHeader>
        <Tiles>
          <Tile label={t("business.sales.month", { month: monthName(t, context.period) })} value={pl.revenue.total} sub={t("data.bookRevenue")} />
          <Tile label={t("business.sales.owed")} value={rows && sumCents(rows.map((row) => row.amountOpen))}
            sub={rows ? t("business.sales.customers", { count: rows.length }) : t("data.unavailable")} />
          <Tile label={t("business.sales.late")} value={null} sub={t("data.invoicePaymentsUnavailable")} />
        </Tiles>
        <Section title={t("business.sales.owed")} count={rows?.length}>
          <LedgerOpenAmounts rows={rows} empty={t("business.owed.none")} t={t} linked />
          {balances.unattributed && <Note>{t("data.unattributed")}</Note>}
        </Section>
        <Section title={t("business.sales.issued")} count={invoices.length}>
          <PostedInvoices invoices={invoices} empty={t("business.sales.none")} t={t} linked salesDetails />
        </Section>
      </>
    );
  }} />;
}
