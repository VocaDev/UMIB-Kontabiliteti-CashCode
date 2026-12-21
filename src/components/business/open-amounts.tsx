import Link from "next/link";
import type { ReactNode } from "react";
import { StatusTag } from "@/components/ui";
import type { PostedInvoice } from "@/modules/invoices/queries";
import { formatDate, type T } from "./i18n";
import { Eur, List, Row } from "./parts";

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
