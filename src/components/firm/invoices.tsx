import { getInvoices, getSalesInvoices } from "@/modules/invoices/queries";
import { postingContext } from "@/modules/ledger/queries";
import type { PeriodContext } from "@/modules/periods/queries";
import type { T } from "@/components/business/i18n";
import { monthName } from "@/components/business/i18n";
import { LinkButton, PageHeader, Section } from "@/components/business/parts";
import { PostedInvoices } from "@/components/business/open-amounts";
import { SalesInvoiceList } from "@/components/business/sales-invoices";

export async function InvoicesScreen({ context, t }: { context: PeriodContext; t: T }) {
  const [sales, purchases] = await Promise.all([getSalesInvoices(context), getInvoices(context, "purchase")]);
  return <>
    <PageHeader title={t("nav.invoices")} lede={context.company.name + " · " + monthName(t, context.period)}>
      <LinkButton href="/partners">{t("nav.partners")}</LinkButton>
      <LinkButton href="/expenses">{t("nav.expenses")}</LinkButton>
      <LinkButton href="/sales/issue" variant="primary">{t("firm.invoices.new")}</LinkButton>
    </PageHeader>
    <Section title={t("firm.invoices.sales")} count={sales.length}>
      <SalesInvoiceList invoices={sales} companyId={context.company.id} role={context.role} posting={postingContext(context.periods)} t={t} />
    </Section>
    <Section title={t("firm.invoices.purchases")} count={purchases.length}>
      <PostedInvoices invoices={purchases} empty={t("data.noPurchases")} t={t} />
    </Section>
  </>;
}
