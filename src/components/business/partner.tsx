import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { sumCents } from "@/lib/money";
import { getInvoices } from "@/modules/invoices/queries";
import { getPartner, getPartnerBalances } from "@/modules/partners/queries";
import { periodEnd } from "@/modules/periods/calendar";
import { PeriodPage } from "./data-page";
import { formatDate } from "./i18n";
import { PostedInvoices } from "./open-amounts";
import { PageHeader, Section, Tile, Tiles } from "./parts";
import { PdfButton, PdfStatus } from "./pdf-export";

export function PartnerScreen({ partnerId, pdf }: { partnerId: string; pdf?: string }) {
  return <PeriodPage titleKey="nav.sales" render={async (context, { t }) => {
    const partner = await getPartner(context, partnerId);
    if (!partner) notFound();
    const hasSales = partner.kind !== "supplier";
    const hasPurchases = partner.kind !== "customer";
    const both = hasSales && hasPurchases;
    const [sales, purchases, balances] = await Promise.all([
      hasSales ? getInvoices(context, "sales", partnerId) : null,
      hasPurchases ? getInvoices(context, "purchase", partnerId) : null,
      getPartnerBalances(context, partnerId),
    ]);
    const groups = [
      { invoices: sales, open: balances.receivables, title: t("business.sales.issued") },
      { invoices: purchases, open: balances.payables, title: t("data.purchaseInvoices") },
    ];
    const kind = t(both ? "data.partnerBoth" : hasSales ? "business.partner.customer" : "business.partner.supplier");
    const nui = partner.nui ? t("business.partner.nui", { nui: partner.nui }) : t("business.partner.noNui");
    const date = formatDate(periodEnd(context.period));
    return (
      <>
        <p className="mb-2 text-sm"><Link href="/sales" className="text-link underline">{t("business.partner.back")}</Link></p>
        <PageHeader title={partner.name} lede={`${kind} · ${nui}`} />
        <PdfStatus context={context} jobId={pdf} back={`/sales/${partnerId}`} t={t} />
        {groups.map(({ invoices, open, title }) => {
          if (!invoices) return null;
          const totals = (
            <Tiles>
              <Tile label={t("business.partner.invoiced")} value={sumCents(invoices.map((invoice) => invoice.grossTotal))}
                sub={t("business.figures.toDate", { date })} />
              <Tile label={t("business.partner.paid")} value={null} />
              <Tile label={t("business.partner.open")} value={open && (open.get(partnerId)?.amountOpen ?? BigInt(0))} />
            </Tiles>
          );
          return (
            <Fragment key={title}>
              {!both && totals}
              <Section title={both ? title : t("business.partner.invoices")} count={invoices.length}>
                {both && <div className="mb-4">{totals}</div>}
                <PostedInvoices invoices={invoices} empty={t("data.noPartnerInvoices")} t={t} pdf={(invoice) => (
                  <PdfButton kind="invoice" target={invoice.id} back={`/sales/${partnerId}`} label={t("export.pdf.invoice")}
                    ariaLabel={t("export.pdf.invoiceLabel", { number: invoice.number })} />
                )} />
              </Section>
            </Fragment>
          );
        })}
        <Section title={t("business.partner.payments")}>
          <p className="text-ink-2">{t("data.invoicePaymentsUnavailable")}</p>
        </Section>
      </>
    );
  }} />;
}
