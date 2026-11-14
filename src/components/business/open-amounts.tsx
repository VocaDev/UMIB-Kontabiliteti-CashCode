import type { PartnerOpenAmount } from "@/lib/demo";
import { formatDate, type T } from "./i18n";
import { Eur, List, Row } from "./parts";

/** Kush ju detyrohet / Çka keni për të paguar: one row per partner, late ones in red. */
export function OpenAmounts({ rows, empty, t, extra }: { rows: PartnerOpenAmount[]; empty: string; t: T; extra?: React.ReactNode }) {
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
