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

export function PartnerScreen({ partnerId }: { partnerId: string }) {
  return <PeriodPage titleKey="nav.sales" render={async (context, { t }) => {
    const partner = await getPartner(context, partnerId);
    if (!partner) notFound();
    const supplier = partner.kind === "supplier";
    const [invoices, balances] = await Promise.all([
      getInvoices(context, supplier ? "purchase" : "sales", partnerId),
      getPartnerBalances(context, partnerId),
    ]);
    const open = supplier ? balances.payables : balances.receivables;
    const kind = t(partner.kind === "both" ? "data.partnerBoth" : supplier ? "business.partner.supplier" : "business.partner.customer");
    const nui = partner.nui ? t("business.partner.nui", { nui: partner.nui }) : t("business.partner.noNui");
    return (
      <>
        <p className="mb-2 text-sm"><Link href="/sales" className="text-link underline">{t("business.partner.back")}</Link></p>
        <PageHeader title={partner.name} lede={`${kind} · ${nui}`} />
        <Tiles>
          <Tile label={t("business.partner.invoiced")} value={sumCents(invoices.map((invoice) => invoice.grossTotal))}
            sub={t("business.figures.toDate", { date: formatDate(periodEnd(context.period)) })} />
          <Tile label={t("business.partner.paid")} value={null} />
          <Tile label={t("business.partner.open")} value={open && (open.get(partnerId)?.amountOpen ?? BigInt(0))} />
        </Tiles>
        <Section title={t("business.partner.invoices")} count={invoices.length}>
          <PostedInvoices invoices={invoices} empty={t("data.noPartnerInvoices")} t={t} />
        </Section>
        <Section title={t("business.partner.payments")}>
          <p className="text-ink-2">{t("data.invoicePaymentsUnavailable")}</p>
        </Section>
      </>
    );
  }} />;
}
