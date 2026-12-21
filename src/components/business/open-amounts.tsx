import Link from "next/link";
import type { ReactNode } from "react";
import { StatusTag } from "@/components/ui";
import type { PostedInvoice } from "@/modules/invoices/queries";
import type { PartnerBalance } from "@/modules/partners";
import type { Period } from "@/modules/periods/calendar";
import { formatDate, monthName, type T } from "./i18n";
import { Eur, List, Row } from "./parts";

export function LedgerOpenAmounts({ rows, empty, t, linked, extra, hasExtra }: {
  rows: PartnerBalance[] | null; empty: string; t: T; linked?: boolean; extra?: ReactNode; hasExtra?: boolean;
}) {
  if (!rows?.length && !hasExtra) return <p className="text-ink-2">{rows ? empty : t("data.unavailable")}</p>;
  return (
    <List>
      {extra}
      {rows === null && <Row>{t("data.unavailable")}</Row>}
      {rows?.map((row) => (
        <Row key={row.partnerId} aside={<Eur value={row.amountOpen} />}>
          {linked ? (
            <Link href={`/sales/${row.partnerId}`} className="block font-medium wrap-anywhere text-link underline">{row.partnerName}</Link>
          ) : <span className="block font-medium wrap-anywhere">{row.partnerName}</span>}
        </Row>
      ))}
    </List>
  );
}

export function PostedInvoices({ invoices, empty, t, linked, pdf }: {
  invoices: PostedInvoice[]; empty: string; t: T; linked?: boolean; pdf?: (invoice: PostedInvoice) => ReactNode;
}) {
  if (!invoices.length) return <p className="text-ink-2">{empty}</p>;
  return (
    <List>
      {invoices.map((invoice) => (
        <Row key={invoice.id} aside={
          <>
            <Eur value={invoice.grossTotal} className="block" />
            {invoice.dueDate && <span className="block text-xs text-ink-2">{t("business.dueOn", { date: formatDate(invoice.dueDate) })}</span>}
          </>
        }>
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium wrap-anywhere">{invoice.number}</span>
            {invoice.reversal && <StatusTag tone="neutral">{t("business.invoice.reversed")}</StatusTag>}
          </span>
          <span className="block text-sm wrap-anywhere text-ink-2">
            {linked ? <Link href={`/sales/${invoice.partnerId}`} className="text-link underline">{invoice.partnerName}</Link> : invoice.partnerName}
            {" · "}{formatDate(invoice.issueDate)}
          </span>
          {/* B86: the Storno that cancelled it, on Regjistrimet (the journal of the month it is in). */}
          {invoice.reversal && (
            <Link href={`/journal#entry-${invoice.reversal.id}`} className="block text-sm text-link underline">
              {t("business.invoice.reversedBy", { entry: invoice.reversal.entryNo, date: formatDate(invoice.reversal.entryDate) })}
            </Link>
          )}
          {pdf && <div className="mt-2">{pdf(invoice)}</div>}
        </Row>
      ))}
    </List>
  );
}

/** What the month's VAT leaves to pay, after the credit of the months before (#384). */
export function VatRow({ vat, period, t }: { vat: { amount: bigint; dueDate: string } | null; period: Period; t: T }) {
  if (!vat || vat.amount <= BigInt(0)) return null;
  return (
    <Row aside={<Eur value={vat.amount} />}>
      <span className="block font-medium">{t("business.owe.vat", { month: monthName(t, period) })}</span>
      <span className="text-sm text-ink-2">{t("business.dueOn", { date: formatDate(vat.dueDate) })}</span>
    </Row>
  );
}
