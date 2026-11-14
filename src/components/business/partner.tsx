// The partner page: one customer's or supplier's invoices, payments and open balance (plan 1.4).
import Link from "next/link";
import { notFound } from "next/navigation";
import { DEMO_COMPANY_ID as COMPANY, DEMO_PERIOD as PERIOD, getPartnerLedger, periodEnd } from "@/lib/demo";
import { formatDate, serverT } from "./i18n";
import { InvoiceList } from "./open-amounts";
import { Eur, List, PageHeader, Row, Section, Tile, Tiles } from "./parts";

export async function PartnerScreen({ partnerId }: { partnerId: string }) {
  const { t } = await serverT();
  const ledger = await getPartnerLedger(COMPANY, partnerId, PERIOD);
  if (!ledger) notFound();
  const { partner } = ledger;
  const end = formatDate(periodEnd(PERIOD));
  const kind = t(partner.kind === "customer" ? "business.partner.customer" : "business.partner.supplier");
  const nui = partner.nui ? t("business.partner.nui", { nui: partner.nui }) : t("business.partner.noNui");

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/sales" className="text-link underline">
          {t("business.partner.back")}
        </Link>
      </p>
      <PageHeader title={partner.name} lede={`${kind} · ${nui}`} />

      <Tiles>
        <Tile label={t("business.partner.invoiced")} value={ledger.invoiced} sub={t("business.figures.toDate", { date: end })} />
        <Tile label={t("business.partner.paid")} value={ledger.paid} />
        <Tile label={t("business.partner.open")} value={ledger.open} />
      </Tiles>

      <Section title={t("business.partner.invoices")} count={ledger.invoices.length}>
        <InvoiceList invoices={ledger.invoices} t={t} />
      </Section>

      <Section title={t("business.partner.payments")} count={ledger.payments.length}>
        {ledger.payments.length ? (
          <List>
            {ledger.payments.map((p) => (
              <Row key={p.id} aside={<Eur value={p.amount} />}>
                <span className="block font-medium">{formatDate(p.date)}</span>
                <span className="block text-sm break-words text-ink-2">
                  {p.description} · {p.invoiceId}
                </span>
              </Row>
            ))}
          </List>
        ) : (
          <p className="text-ink-2">{t("business.partner.noPayments", { date: end })}</p>
        )}
      </Section>
    </>
  );
}
