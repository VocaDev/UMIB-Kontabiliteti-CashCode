// The rent of the month and the tax held back from it (#392), on Muaji and on Periudhat: what WR declares, and a
// question for each rent nobody answered yet, whichever way it came into the books (the form, a photo, the bank).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { StatusTag } from "../ui";
import { formatMoney } from "../../lib/money";
import { getRentRows, withheldTotal, type RentRow } from "../../modules/ledger/rent-queries";
import { periodEnd, periodStart } from "../../modules/periods/calendar";
import { monthlyDeadline } from "../../modules/periods/filing-deadlines";
import type { PeriodContext } from "../../modules/periods/queries";
import { formatDate, type T } from "./i18n";
import { List, Row, Section } from "./parts";
import { RentTaxAnswer } from "./rent-tax-answer";

const TAGS = { withheld: "ok", exempt: "neutral", open: "warn" } as const;

export async function RentTax({ context, t }: { context: PeriodContext; t: T }) {
  const { period, role } = context;
  const rows = await getRentRows(context, periodStart(period), periodEnd(period));
  return <RentTaxSection rows={rows} dueDate={monthlyDeadline(period, "rent")} canAnswer={role !== "owner" && period.status === "open"} t={t} />;
}

export function RentTaxSection({ rows, dueDate, canAnswer, t }: { rows: RentRow[]; dueDate: string; canAnswer: boolean; t: T }) {
  if (!rows.length) return null;
  const total = withheldTotal(rows);
  return (
    <Section title={t("rentTax.title")}>
      <p className="mb-3 text-sm text-ink-2">{t("rentTax.help")}</p>
      <List>
        {rows.map((row) => {
          const amounts = { base: formatMoney(row.base), tax: formatMoney(row.tax), rest: formatMoney(row.base - row.tax) };
          return (
            <Row key={row.entryId} aside={<StatusTag tone={TAGS[row.state]}>{t(`rentTax.tag.${row.state}`)}</StatusTag>}>
              <span className="block font-medium wrap-anywhere">{row.description}</span>
              <span className="block text-sm text-ink-2">{formatDate(row.date)}{row.partnerName ? ` · ${row.partnerName}` : ` · ${t("rentTax.noLandlord")}`}</span>
              <span className="mt-1 block text-sm">{t(row.state === "open" ? `rentTax.open.${row.mode}` : `rentTax.${row.state}`, amounts)}</span>
              {canAnswer && row.state !== "withheld" && <RentTaxAnswer entryId={row.entryId} tax={amounts.tax} exempt={row.state === "exempt"} />}
            </Row>
          );
        })}
        {total > BigInt(0) && <Row aside={<span className="font-semibold whitespace-nowrap tabular-nums">{formatMoney(total)} €</span>}>
          <span className="font-semibold">{t("rentTax.total", { date: formatDate(dueDate) })}</span>
        </Row>}
      </List>
    </Section>
  );
}
