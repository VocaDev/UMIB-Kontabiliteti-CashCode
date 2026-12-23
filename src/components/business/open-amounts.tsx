import Link from "next/link";
import type { ReactNode } from "react";
import { ListCell, ListRow, ListTable, StatusTag } from "@/components/ui";
import type { PostedInvoice } from "@/modules/invoices/queries";
import { formatDate, type T } from "./i18n";
import { Eur } from "./parts";

export function PostedInvoices({ invoices, empty, t, linked, pdf }: {
  invoices: PostedInvoice[]; empty: string; t: T; linked?: boolean; pdf?: (invoice: PostedInvoice) => ReactNode;
}) {
  if (!invoices.length) return <p className="text-ink-2">{empty}</p>;
  return (
    <ListTable columns={`9rem minmax(0, 1fr) 7rem ${pdf ? "6.5rem 7rem" : "7rem"}`} heads={[
      t("reports.ledger.number"), t("export.partner"), t("firm.requests.due"),
      ...(pdf ? [""] : []), { label: t("books.total"), right: true },
    ]}>
      {invoices.map((invoice) => (
        <ListRow key={invoice.id}>
          <ListCell kind="main">
            {invoice.number}
            <span className="block text-[13px] font-normal text-ink-3">{formatDate(invoice.issueDate)}</span>
          </ListCell>
          <ListCell>
            {linked ? <Link href={`/sales/${invoice.partnerId}`} className="text-link underline">{invoice.partnerName}</Link> : invoice.partnerName}
            {invoice.reversal && <span className="ml-3"><StatusTag tone="neutral">{t("business.invoice.reversed")}</StatusTag></span>}
          </ListCell>
          <ListCell label={t("firm.requests.due")}>{invoice.dueDate && formatDate(invoice.dueDate)}</ListCell>
          {pdf && <ListCell kind="actions">{pdf(invoice)}</ListCell>}
          <ListCell kind="amount"><Eur value={invoice.grossTotal} /></ListCell>
          {/* B86: the Storno that cancelled it, on Regjistrimet (the journal of the month it is in). */}
          {invoice.reversal && (
            <ListCell kind="full">
              <Link href={`/journal#entry-${invoice.reversal.id}`} className="text-link underline">
                {t("business.invoice.reversedBy", { entry: invoice.reversal.entryNo, date: formatDate(invoice.reversal.entryDate) })}
              </Link>
            </ListCell>
          )}
        </ListRow>
      ))}
    </ListTable>
  );
}
