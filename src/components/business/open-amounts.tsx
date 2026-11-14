import type { ReactNode } from "react";
import type { PartnerOpenAmount, Period, VatDue } from "@/lib/demo";
import { formatDate, monthName, type T } from "./i18n";
import { Eur, List, Row } from "./parts";

/** Kush ju detyrohet / Çka keni për të paguar: one row per partner, late ones in red. */
export function OpenAmounts({ rows, empty, t, extra }: { rows: PartnerOpenAmount[]; empty: string; t: T; extra?: ReactNode }) {
  if (!rows.length && !extra) return <p className="text-ink-2">{empty}</p>;
  return (
    <List>
      {extra}
      {rows.map((p) => (
        <Row key={p.partnerId} aside={<Eur value={p.amountOpen} />}>
          <span className="block font-medium">{p.partnerName}</span>
          {p.daysOverdue > 0 ? (
            <span className="text-sm text-bad">{t("business.lateDays", { days: p.daysOverdue })}</span>
          ) : (
            p.oldestDueDate && <span className="text-sm text-ink-2">{t("business.dueOn", { date: formatDate(p.oldestDueDate) })}</span>
          )}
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
