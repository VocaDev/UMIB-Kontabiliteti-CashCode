import { formatMoney, MONEY_FORMAT, sumCents } from "../../lib/money";
import type { OwnerInvoice } from "../../modules/invoices/owner-queries";
import type { getOwnerTrend } from "../../modules/ledger/owner-queries";
import { periodKey, type AccountingPeriod } from "../../modules/periods/calendar";
import { formatDate, monthName, type T } from "../business/i18n";
import { Eur, List, Row, Section } from "../business/parts";

const zero = BigInt(0);
const abs = (value: bigint) => value < zero ? -value : value;

export function percentChange(current: bigint, previous: bigint, lang: "sq" | "en", profit = false) {
  if (previous === zero || (profit && (previous < zero || current < zero))) return null;
  const delta = current - previous;
  const denominator = abs(previous);
  const tenths = (abs(delta) * BigInt(1000) + denominator / BigInt(2)) / denominator;
  const sign = delta < zero ? MONEY_FORMAT.minus : "+";
  const decimal = lang === "sq" ? "," : ".";
  return `${sign}${tenths / BigInt(10)}${decimal}${tenths % BigInt(10)}%`;
}

export function checkedThrough(period: AccountingPeriod, periods: AccountingPeriod[]) {
  const earlier = periods.filter((row) => periodKey(row) < periodKey(period))
    .sort((a, b) => periodKey(a).localeCompare(periodKey(b)));
  let checked: AccountingPeriod | undefined;
  for (const candidate of earlier) {
    if (candidate.status === "open") break;
    checked = candidate;
  }
  return checked;
}

const metrics = ["profit", "income", "expenses"] as const;

export function TrendChart({ points, selected, t }: {
  points: Awaited<ReturnType<typeof getOwnerTrend>>; selected?: string; t: T;
}) {
  const metric = metrics.find((key) => key === selected) ?? "profit";
  const values = points.map((point) => point[metric]);
  const scale = values.reduce((max, value) => abs(value) > max ? abs(value) : max, zero);
  const positive = values.some((value) => value > zero);
  const negative = values.some((value) => value < zero);
  return <Section title={t("ceo.chart.title")}>
    <nav aria-label={t("ceo.chart.metric")} className="mb-4 flex flex-wrap gap-2">
      {metrics.map((key) => <a key={key} href={`/summary?chart=${key}`} aria-current={key === metric ? "page" : undefined}
        className="rounded-(--r) px-3 py-2 text-sm font-medium text-link underline aria-[current=page]:bg-soft aria-[current=page]:text-ink">
        {t(`ceo.chart.${key}`)}
      </a>)}
    </nav>
    {points.length > 0 && <ul className="grid gap-x-1 rounded-(--r-lg) border border-rule p-3 sm:gap-x-3"
      style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
      {points.map(({ period }, index) => {
        const value = values[index];
        const ratio = scale === zero ? 0 : Number(abs(value) * BigInt(1000) / scale);
        const size = value === zero ? "0" : `max(2px, ${ratio / 10}%)`;
        const label = monthName(t, period);
        return <li key={period.id} tabIndex={0} title={`${label} · ${formatMoney(value)} €`}
          className="min-w-0 rounded text-center focus-visible:outline-2 focus-visible:outline-link">
          {(positive || !negative) && <div aria-hidden="true" className="flex h-16 items-end justify-center sm:h-24">
            {value > zero && <span className="w-2/3 rounded-t bg-link" style={{ height: size }} />}
          </div>}
          <div aria-hidden="true" className="-mx-0.5 border-t border-rule sm:-mx-1.5" />
          {negative && <div aria-hidden="true" className="flex h-16 justify-center sm:h-24">
            {value < zero && <span className="w-2/3 rounded-b bg-bad" style={{ height: size }} />}
          </div>}
          <p className="mt-2 text-xs text-ink-2 wrap-anywhere">{label}</p>
          <p className="mt-1 text-xs font-medium tabular-nums wrap-anywhere">{formatMoney(value)} €</p>
        </li>;
      })}
    </ul>}
  </Section>;
}

export function UpcomingPayments({ invoices, vat, month, today, t }: {
  invoices: OwnerInvoice[]; vat: { amount: bigint; dueDate: string } | null; month: string; today: string; t: T;
}) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 30);
  const cutoff = date.toISOString().slice(0, 10);
  const due: { id: string; name: string; number: string | null; date: string; amount: bigint }[] = [];
  const other = [];
  for (const invoice of invoices) {
    if (invoice.draft || invoice.kind !== "purchase" || invoice.amountOpen <= zero) continue;
    if (!invoice.dueDate || invoice.dueDate > cutoff) {
      other.push(invoice.amountOpen);
    } else {
      due.push({ id: invoice.id, name: invoice.partnerName, number: invoice.number, date: invoice.dueDate, amount: invoice.amountOpen });
    }
  }
  if (vat && vat.amount > zero && vat.dueDate <= cutoff) {
    due.push({ id: "vat", name: t("ceo.due.vat", { month }), number: null, date: vat.dueDate, amount: vat.amount });
  }
  due.sort((a, b) => a.date.localeCompare(b.date));
  const overdue = due.filter((item) => item.date < today);
  const upcoming = due.filter((item) => item.date >= today);
  const rows = (items: typeof due) => <List>{items.map((item) => <Row key={item.id} aside={<Eur value={item.amount} />}>
    <p className="font-medium wrap-anywhere">{item.name}</p>
    <p className="text-sm text-ink-2 wrap-anywhere">
      {item.number && <>{item.number} · </>}{t("ceo.invoices.due", { date: formatDate(item.date) })}
    </p>
  </Row>)}</List>;
  return <>
    {overdue.length > 0 && <div className="mb-4">
      <h3 className="mb-2 text-sm font-medium text-warn">
        {t("ceo.due.overdue", { amount: formatMoney(sumCents(overdue.map((item) => item.amount))) })}
      </h3>
      {rows(overdue)}
    </div>}
    <h3 className="mb-2 text-sm font-medium">{t("ceo.due.title", { date: formatDate(today) })}</h3>
    {upcoming.length ? rows(upcoming) : <p className="text-sm text-ink-2">{t("ceo.due.none")}</p>}
    {vat && vat.amount > zero && vat.dueDate > cutoff && <p className="mt-2 text-sm text-ink-2 wrap-anywhere">
      {t("ceo.due.vatLater", { month, amount: formatMoney(vat.amount), date: formatDate(vat.dueDate) })}
    </p>}
    {other.length > 0 && <p className="mt-2 text-sm text-ink-2 wrap-anywhere">
      {t("ceo.due.other", { count: other.length, amount: formatMoney(sumCents(other)) })}
    </p>}
  </>;
}
