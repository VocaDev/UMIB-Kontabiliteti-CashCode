// The company's sales invoices with their status (#156): rows that wrap on a phone, and "Arkëto" on an open one.
// A reversed invoice stays in the list as "Stornuar", with its Storno (#326, F6). The owner role only reads.
// Relative imports, so vitest can load this file.
import Link from "next/link";
import { formatMoney, fromCents } from "../../lib/money";
import { invoiceStatus, type InvoiceStatus } from "../../modules/invoices/payment";
import type { SalesInvoice } from "../../modules/invoices/queries";
import type { CompanyContext } from "../../modules/tenancy/queries";
import type { PostingContext } from "../ledger/plain-draft";
import { formatDate } from "../ui/postingDate";
import { StatusTag, type Tone } from "../ui/StatusTag";
import { CollectPayment } from "./collect-payment";
import type { T } from "./i18n";
import { Eur, List, Note, Row } from "./parts";

const TONES: Record<InvoiceStatus, Tone> = { open: "info", partlyPaid: "warn", paid: "ok" };

export function SalesInvoiceList({ invoices, companyId, role, posting, t }: {
  invoices: SalesInvoice[]; companyId: string; role: CompanyContext["role"]; posting: PostingContext; t: T;
}) {
  if (!invoices.length) return <p className="text-ink-2">{t("invoiceList.none")}</p>;
  const canCollect = role !== "owner";
  return (
    <>
      <List>
        {invoices.map((invoice) => {
          const status = invoiceStatus(invoice);
          const { reversal } = invoice;
          return (
            <Row key={invoice.id} aside={
              <div className="flex flex-col items-end gap-1">
                <span className="text-sm text-ink-2">{t("books.total")} <Eur value={invoice.grossTotal} /></span>
                {!reversal && <span className="text-sm text-ink-2">{t("business.partner.paid")} <Eur value={invoice.amountPaid} /></span>}
                {!reversal && <span className="font-medium">{t("business.partner.open")} <Eur value={invoice.amountOpen} /></span>}
                {canCollect && !reversal && status !== "paid" && (
                  <CollectPayment companyId={companyId} invoiceId={invoice.id} number={invoice.number}
                    partnerName={invoice.partnerName} issueDate={invoice.issueDate} posting={posting}
                    amountOpen={fromCents(invoice.amountOpen)} shownOpen={formatMoney(invoice.amountOpen)} />
                )}
              </div>
            }>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium wrap-anywhere">{invoice.number}</span>
                {reversal
                  ? <StatusTag tone="neutral">{t("business.invoice.reversed")}</StatusTag>
                  : <StatusTag tone={TONES[status]}>{t(`invoiceList.status.${status}`)}</StatusTag>}
              </div>
              <span className="mt-1 block text-sm wrap-anywhere text-ink-2">
                <Link href={`/sales/${invoice.partnerId}`} className="text-link underline">{invoice.partnerName}</Link>
                {" · "}{formatDate(invoice.issueDate)}
                {!reversal && invoice.dueDate && <>{" · "}{t("business.dueOn", { date: formatDate(invoice.dueDate) })}</>}
              </span>
              {/* The Storno that cancelled it, on Regjistrimet, as on the other lists. */}
              {reversal && (
                <Link href={`/journal#entry-${reversal.id}`} className="mt-1 block text-sm text-link underline">
                  {t("business.invoice.reversedBy", { entry: reversal.entryNo, date: formatDate(reversal.entryDate) })}
                </Link>
              )}
            </Row>
          );
        })}
      </List>
      {!canCollect && <Note>{t("invoiceList.readOnly")}</Note>}
    </>
  );
}
