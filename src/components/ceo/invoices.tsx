import { getOwnerInvoices } from "../../modules/invoices/owner-queries";
import { invoiceStatus, todayInKosovo, type InvoiceStatus } from "../../modules/invoices/payment";
import { periodEnd } from "../../modules/periods/calendar";
import { PeriodPage } from "../business/data-page";
import { formatDate } from "../business/i18n";
import { Eur, List, PageHeader, Row } from "../business/parts";
import { StatusTag, type Tone } from "../ui/StatusTag";

const TONES: Record<InvoiceStatus, Tone> = { open: "info", partlyPaid: "warn", paid: "ok" };

export function OwnerInvoicesScreen() {
  return <PeriodPage titleKey="nav.invoices" render={async (context, { t }) => {
    const rows = await getOwnerInvoices(context, "throughPeriod");
    const today = todayInKosovo();
    return <>
      <PageHeader title={t("nav.invoices")} lede={t("ceo.invoices.lede", { date: formatDate(periodEnd(context.period)) })} />
      {rows.length ? <List>{rows.map((row) => {
        const status = invoiceStatus(row);
        return <Row key={row.id} aside={<>
          <p className="text-sm text-ink-2">{t("ceo.invoices.total")} <Eur value={row.grossTotal} /></p>
          <p className="text-sm font-medium">{t("ceo.invoices.amountOpen")} <Eur value={row.amountOpen} /></p>
        </>}>
          <p className="font-medium wrap-anywhere">{row.partnerName}</p>
          <p className="text-sm text-ink-2 wrap-anywhere">{row.number} · {formatDate(row.issueDate)} · {t(
            row.kind === "sales" ? "ceo.invoices.salesInvoice" : "ceo.invoices.purchaseInvoice",
          )}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
            <StatusTag tone={TONES[status]}>{t(`invoiceList.status.${status}`)}</StatusTag>
            <span className="wrap-anywhere">
              {row.dueDate ? t("ceo.invoices.due", { date: formatDate(row.dueDate) }) : t("ceo.invoices.noDue")}
              {row.amountOpen > BigInt(0) && row.dueDate && row.dueDate < today &&
                <> · <span className="text-warn">{t("ceo.invoices.overdue")}</span></>}
            </span>
          </p>
        </Row>;
      })}</List> : <p className="text-ink-2">{t("ceo.invoices.none")}</p>}
    </>;
  }} />;
}
