// Faturat, for the accountant: the sales and purchase invoices of the period, with what is still open.
import { formatDate, monthName, serverT, type T } from "@/components/business/i18n";
import { Button, StatusTag } from "@/components/ui";
import { Eur, List, PageHeader, Row, Section } from "@/components/business/parts";
import { DEMO_PERIOD as PERIOD, getInvoices, type Invoice } from "@/lib/demo";

function Invoices({ invoices, t }: { invoices: Invoice[]; t: T }) {
  if (!invoices.length) return <p className="text-ink-2">{t("firm.invoices.none")}</p>;
  return (
    <List>
      {invoices.map((invoice) => (
        <Row key={invoice.id} aside={<Eur value={invoice.grossTotal} />}>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{invoice.number}</span>
            <span className="text-sm text-ink-2">{formatDate(invoice.issueDate)}</span>
            {invoice.amountOpen === BigInt(0) ? (
              <StatusTag tone="ok">{t("business.invoice.paid")}</StatusTag>
            ) : invoice.daysOverdue > 0 ? (
              <StatusTag tone="bad">{t("business.lateDays", { days: invoice.daysOverdue })}</StatusTag>
            ) : (
              <StatusTag tone="warn">{t("firm.invoices.open")}</StatusTag>
            )}
          </span>
          <span className="block text-sm break-words text-ink-2">{invoice.partnerName}</span>
          <span className="block text-xs text-ink-2">
            {t("firm.invoices.accounts", { account: invoice.accountCode })}
            {invoice.dueDate && ` · ${t("business.dueOn", { date: formatDate(invoice.dueDate) })}`}
          </span>
        </Row>
      ))}
    </List>
  );
}

export async function InvoicesScreen({ companyId }: { companyId: string }) {
  const { t } = await serverT();
  const [sales, purchases] = await Promise.all([getInvoices(companyId, PERIOD, "sales"), getInvoices(companyId, PERIOD, "purchase")]);

  return (
    <>
      <PageHeader title={t("nav.invoices")} lede={t("firm.invoices.lede", { month: monthName(t, PERIOD) })}>
        <Button variant="primary" disabledReason={t("business.reason.database")}>
          {t("firm.invoices.new")}
        </Button>
      </PageHeader>
      <Section title={t("firm.invoices.sales")} count={sales.length}>
        <Invoices invoices={sales} t={t} />
      </Section>
      <Section title={t("firm.invoices.purchases")} count={purchases.length}>
        <Invoices invoices={purchases} t={t} />
      </Section>
    </>
  );
}
