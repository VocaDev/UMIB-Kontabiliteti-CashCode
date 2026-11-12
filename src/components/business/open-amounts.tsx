import Link from "next/link";
import type { ReactNode } from "react";
import { StatusTag } from "@/components/ui";
import type { Invoice, PartnerOpenAmount, Period, VatDue } from "@/lib/demo";
import { formatDate, monthName, type T } from "./i18n";
import { Eur, List, Row } from "./parts";

type OpenAmountsProps = {
  rows: PartnerOpenAmount[];
  empty: string;
  t: T;
  extra?: ReactNode;
  /** Opens the partner page from the name. */
  linked?: boolean;
  /** Shown under a partner that is late, such as the reminder button. */
  lateAction?: ReactNode;
};

/** Kush ju detyrohet / Çka keni për të paguar: one row per partner, late ones in red. */
export function OpenAmounts({ rows, empty, t, extra, linked, lateAction }: OpenAmountsProps) {
  if (!rows.length && !extra) return <p className="text-ink-2">{empty}</p>;
  return (
    <List>
      {extra}
      {rows.map((p) => (
        <Row key={p.partnerId} aside={<Eur value={p.amountOpen} />}>
          {linked ? (
            <Link href={`/sales/${p.partnerId}`} className="block font-medium text-link underline">
              {p.partnerName}
            </Link>
          ) : (
            <span className="block font-medium">{p.partnerName}</span>
          )}
          {p.daysOverdue > 0 ? (
            <span className="text-sm text-bad">{t("business.lateDays", { days: p.daysOverdue })}</span>
          ) : (
            p.oldestDueDate && <span className="text-sm text-ink-2">{t("business.dueOn", { date: formatDate(p.oldestDueDate) })}</span>
          )}
          {p.daysOverdue > 0 && lateAction && <div className="mt-3">{lateAction}</div>}
        </Row>
      ))}
    </List>
  );
}

function InvoiceState({ invoice, t }: { invoice: Invoice; t: T }) {
  if (invoice.amountOpen <= BigInt(0)) return <StatusTag tone="ok">{t("business.invoice.paid")}</StatusTag>;
  if (invoice.daysOverdue > 0) return <span className="block text-sm text-bad">{t("business.lateDays", { days: invoice.daysOverdue })}</span>;
  return invoice.dueDate ? <span className="block text-sm text-ink-2">{t("business.dueOn", { date: formatDate(invoice.dueDate) })}</span> : null;
}

/** Issued invoices: number, partner, date, total, and whether it is paid. */
export function InvoiceList({ invoices, t, linked }: { invoices: Invoice[]; t: T; linked?: boolean }) {
  return (
    <List>
      {invoices.map((invoice) => (
        <Row
          key={invoice.id}
          aside={
            <>
              <Eur value={invoice.grossTotal} className="block" />
              <InvoiceState invoice={invoice} t={t} />
            </>
          }
        >
          <span className="block font-medium">{invoice.number}</span>
          <span className="block text-sm text-ink-2">
            {linked ? (
              <Link href={`/sales/${invoice.partnerId}`} className="text-link underline">
                {invoice.partnerName}
              </Link>
            ) : (
              invoice.partnerName
            )}{" "}
            · {formatDate(invoice.issueDate)}
          </span>
        </Row>
      ))}
    </List>
  );
}

/** What the owner has to pay: the month's VAT first, then the suppliers. */
export function ToPay({ owe, vat, period, t }: { owe: PartnerOpenAmount[]; vat: VatDue; period: Period; t: T }) {
  const vatRow = vat.amount > BigInt(0) && (
    <Row aside={<Eur value={vat.amount} />}>
      <span className="block font-medium">{t("business.owe.vat", { month: monthName(t, period) })}</span>
      <span className="text-sm text-ink-2">{t("business.dueOn", { date: formatDate(vat.dueDate) })}</span>
    </Row>
  );
  return <OpenAmounts rows={owe} empty={t("business.owe.none")} t={t} extra={vatRow} />;
}
