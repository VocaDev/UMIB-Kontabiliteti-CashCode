import Link from "next/link";
import type { ReactNode } from "react";
import type { PostedInvoice } from "@/modules/invoices/queries";
import type { PartnerBalance } from "@/modules/partners/queries";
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

export function PostedInvoices({ invoices, empty, t, linked, salesDetails }: {
  invoices: PostedInvoice[]; empty: string; t: T; linked?: boolean; salesDetails?: boolean;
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
          {salesDetails
            ? <Link href={`/sales/new?invoice=${invoice.id}`} className="block font-medium wrap-anywhere text-link underline">{invoice.number}</Link>
            : <span className="block font-medium wrap-anywhere">{invoice.number}</span>}
          <span className="block text-sm wrap-anywhere text-ink-2">
            {linked ? <Link href={`/sales/${invoice.partnerId}`} className="text-link underline">{invoice.partnerName}</Link> : invoice.partnerName}
            {" · "}{formatDate(invoice.issueDate)}
          </span>
        </Row>
      ))}
    </List>
  );
}

export function VatRow({ vat, period, t }: { vat: { amount: bigint; dueDate: string } | null; period: Period; t: T }) {
  if (!vat || vat.amount <= BigInt(0)) return null;
  return (
    <Row aside={<Eur value={vat.amount} />}>
      <span className="block font-medium">{t("business.owe.vat", { month: monthName(t, period) })}</span>
      <span className="text-sm text-ink-2">{t("business.dueOn", { date: formatDate(vat.dueDate) })}</span>
    </Row>
  );
}
