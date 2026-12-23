// The company's sales invoices with their status (#156): a table that becomes short blocks on a phone, and "Arkëto" on an open one.
// A reversed invoice stays in the list as "Stornuar", with its Storno (#326, F6). The owner role only reads.
// Relative imports, so vitest can load this file.
import Link from "next/link";
import { formatMoney, fromCents } from "../../lib/money";
import { invoiceStatus, type InvoiceStatus } from "../../modules/invoices/payment";
import type { SalesInvoice } from "../../modules/invoices/queries";
import type { CompanyContext } from "../../modules/tenancy/queries";
import type { PostingContext } from "../ledger/plain-draft";
import { formatDate } from "../ui/postingDate";
import { ListCell, ListRow, ListTable } from "../ui/ListTable";
import { StatusTag, type Tone } from "../ui/StatusTag";
import { CollectPayment } from "./collect-payment";
import type { ReactNode } from "react";
import type { T } from "./i18n";
import { DueDate } from "./due-date";
import { Eur, Note } from "./parts";

const TONES: Record<InvoiceStatus, Tone> = { open: "info", partlyPaid: "warn", paid: "ok" };

export function SalesInvoiceList({ invoices, companyId, role, posting, t, pdf }: {
  invoices: SalesInvoice[]; companyId: string; role: CompanyContext["role"]; posting: PostingContext; t: T;
  /** The PDF button of an invoice (#410). */
  pdf?: (invoice: SalesInvoice) => ReactNode;
}) {
  if (!invoices.length) return <p className="text-ink-2">{t("invoiceList.none")}</p>;
  const canCollect = role !== "owner";
  return (
    <>
      <ListTable wide columns="8.5rem minmax(0, 1fr) 8rem 9rem 7rem 7rem 8.5rem" heads={[
        t("reports.ledger.number"), t("export.partner"), t("firm.requests.due"), t("ceo.invoices.status"),
        { label: t("books.total"), right: true }, { label: t("business.partner.open"), right: true }, "",
      ]}>
        {invoices.map((invoice) => {
          const status = invoiceStatus(invoice);
          const { reversal } = invoice;
          const late = !reversal && status !== "paid" && !!invoice.dueDate && invoice.dueDate < posting.today;
          return (
            <ListRow key={invoice.id}>
              <ListCell kind="main">
                {invoice.number}
                <span className="block text-[13px] font-normal text-ink-3">{formatDate(invoice.issueDate)}</span>
              </ListCell>
              <ListCell><Link href={`/sales/${invoice.partnerId}`} className="text-link underline">{invoice.partnerName}</Link></ListCell>
              <ListCell label={t("firm.requests.due")}>
                {!reversal && invoice.dueDate && <DueDate date={invoice.dueDate} late={late} t={t} />}
              </ListCell>
              <ListCell>
                {reversal
                  ? <StatusTag tone="neutral">{t("business.invoice.reversed")}</StatusTag>
                  : <StatusTag tone={TONES[status]}>{t(`invoiceList.status.${status}`)}</StatusTag>}
                {status === "partlyPaid" && !reversal && <span className="block text-[13px] text-ink-3">
                  {t("business.partner.paid")} <Eur value={invoice.amountPaid} />
                </span>}
              </ListCell>
              <ListCell kind="money" label={t("books.total")}><Eur value={invoice.grossTotal} /></ListCell>
              <ListCell kind="amount" label={reversal ? undefined : t("business.partner.open")}>
                {!reversal && <Eur value={invoice.amountOpen} />}
              </ListCell>
              <ListCell kind="actions">
                <div className="flex flex-wrap justify-end gap-2 lt:justify-start">
                {pdf?.(invoice)}
                {canCollect && !reversal && status !== "paid" && (
                  <CollectPayment companyId={companyId} invoiceId={invoice.id} number={invoice.number}
                    partnerName={invoice.partnerName} issueDate={invoice.issueDate} posting={posting}
                    amountOpen={fromCents(invoice.amountOpen)} shownOpen={formatMoney(invoice.amountOpen)} />
                )}
                </div>
              </ListCell>
              {/* The Storno that cancelled it, on Regjistrimet, as on the other lists. */}
              {reversal && (
                <ListCell kind="full">
                  <Link href={`/journal#entry-${reversal.id}`} className="text-link underline">
                    {t("business.invoice.reversedBy", { entry: reversal.entryNo, date: formatDate(reversal.entryDate) })}
                  </Link>
                </ListCell>
              )}
            </ListRow>
          );
        })}
      </ListTable>
      {!canCollect && <Note>{t("invoiceList.readOnly")}</Note>}
    </>
  );
}
