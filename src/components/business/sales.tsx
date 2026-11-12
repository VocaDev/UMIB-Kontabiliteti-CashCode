// Shitjet: issuing invoices, the invoices issued, and who owes the owner money.
import { Button } from "@/components/ui";
import {
  DEMO_COMPANY_ID as COMPANY,
  DEMO_PERIOD as PERIOD,
  getInvoices,
  getProfitAndLoss,
  getReceivables,
  getReceivablesTotals,
} from "@/lib/demo";
import { monthName, serverT } from "./i18n";
import { InvoiceList, OpenAmounts } from "./open-amounts";
import { DisabledActions, PageHeader, Section, Tile, Tiles } from "./parts";

export async function SalesScreen() {
  const { t } = await serverT();
  const [pl, invoices, owed, totals] = await Promise.all([
    getProfitAndLoss(COMPANY, PERIOD),
    getInvoices(COMPANY, PERIOD, "sales"),
    getReceivables(COMPANY, PERIOD),
    getReceivablesTotals(COMPANY, PERIOD),
  ]);

  return (
    <>
      <PageHeader title={t("nav.sales")} lede={t("business.sales.lede")}>
        {/* Plan 2.6: an invoice is never issued without a customer. When this opens (#80), the form
            requires one, and VAT is added by itself for a VAT-registered company. The price uses the
            money field of #78, so "1.234" is never booked as 1,23 €. */}
        <Button variant="primary" disabledReason={t("business.reason.database")}>
          {t("business.sales.issue")}
        </Button>
      </PageHeader>

      <Tiles>
        <Tile label={t("business.sales.month", { month: monthName(t, PERIOD) })} value={pl.revenue.total} sub={t("business.sales.noVat")} />
        <Tile label={t("business.sales.owed")} value={totals.total} sub={t("business.sales.customers", { count: totals.count })} />
        <Tile label={t("business.sales.late")} value={totals.late} sub={t("business.sales.customers", { count: totals.lateCount })} />
      </Tiles>

      <Section title={t("business.sales.owed")} count={owed.length}>
        <OpenAmounts
          rows={owed}
          empty={t("business.owed.none")}
          t={t}
          linked
          lateAction={<DisabledActions labels={[t("business.sales.remind")]} reason={t("business.reason.email")} primary={false} />}
        />
      </Section>

      <Section title={t("business.sales.issued")} count={invoices.length}>
        {invoices.length ? <InvoiceList invoices={invoices} t={t} linked /> : <p className="text-ink-2">{t("business.sales.none")}</p>}
      </Section>
    </>
  );
}
