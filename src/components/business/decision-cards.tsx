// The three cards of Përmbledhja (#219), for the CEO of a client and for the own business: how long the cash
// lasts, whether the profit is improving, and who owes whom. They only read. On the own business each open row
// links to the page that collects or pays it; the CEO gets no link that writes.
// Relative imports, so vitest can load this file.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { formatMoney } from "../../lib/money";
import type { getOwnerTrend } from "../../modules/ledger/owner-queries";
import { periodKey } from "../../modules/periods/calendar";
import type { OpenAmounts } from "../../modules/reports/cards-queries";
import {
  AGES, aging, cashForecast, groupItems, isLate, lateAmount, sumItems, type OpenGroup, type OpenItem,
} from "../../modules/reports/open-items";
import type { Lang } from "../shell/messages";
import { DueDate } from "./due-date";
import { formatDate, monthName, type T } from "./i18n";
import { MonthLink } from "./month-link";
import { ListCell, ListRow, ListTable } from "../ui/ListTable";
import { AccountLines, Disclosure, Eur } from "./parts";

const ZERO = BigInt(0);
const TOP = 5;
const FORECAST_TOP = 3;
/** The height of the tallest bar of the profit picture. */
const BAR_PX = 80;
type Side = "receivable" | "payable";
type Trend = Awaited<ReturnType<typeof getOwnerTrend>>;

/** The words for a line: the partner's or the account's name, or what it is when it has none. */
export function itemLabel({ kind, name, month }: OpenItem, side: Side, t: T): string {
  if (name !== null) return name;
  switch (kind) {
    case "opening": return t("cards.item.opening");
    case "noPartner": return t(side === "receivable" ? "cards.item.noCustomer" : "business.owe.noSupplier");
    case "vat": case "wages": case "wage_tax": case "pension": case "rent_tax": case "income_tax":
      return month ? t(`cards.item.${kind}`, { month: monthName(t, month) }) : t(`cards.item.${kind}.earlier`);
    default: return t("cards.item.unmatched");
  }
}

/** Where the own business settles a row. Null when Kontix has no form for it. */
function actionHref({ kind, settles, abroad }: OpenItem, side: Side) {
  if (kind === "invoice") return side === "receivable" ? "/sales#faturat" : "/expenses#faturat";
  if (kind === "vat") return "/month";
  if (abroad) return "/expenses#nga-jashte";
  if (!settles) return null;
  if (side === "receivable") return "/sales#pa-fature";
  return kind === "wages" || kind === "wage_tax" || kind === "pension" || kind === "rent_tax" || kind === "income_tax" ? "/expenses#pagat" : "/expenses#pa-fature";
}

function Due({ dueDate, late, t }: { dueDate: string | null; late: boolean; t: T }) {
  if (!dueDate) return <>{t("cards.age.noDate")}</>;
  const text = t("business.dueOn", { date: formatDate(dueDate) });
  return late ? <span className="font-medium text-bad">{text} · {t("cards.late")}</span> : text;
}

function Line({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return (
    <li className="flex items-start justify-between gap-3 py-1.5">
      <div className="min-w-0">{children}</div>
      <div className="shrink-0 text-right">{aside}</div>
    </li>
  );
}

function CardTitle({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id} className="text-[15px] font-semibold">{children}</h2>;
}

const CARD = "min-w-0 rounded-(--r-lg) border border-rule-2 p-4";
const BIG = "block text-(length:--fs-figure) font-semibold leading-tight tracking-tight";

/** One row per name in the cards. `act` gives the row's own link. */
function OpenGroupRow({ group, side, t, act }: { group: OpenGroup; side: Side; t: T; act?: boolean }) {
  const label = itemLabel(group.first, side, t);
  const href = act ? actionHref(group.first, side) : null;
  return (
    <Line aside={<>
      <Eur value={group.amount} className="block font-medium" />
      {href && <Link href={href} aria-label={t(side === "receivable" ? "cards.collectFrom" : "cards.payTo", { name: label })}
        className="text-sm font-medium text-link underline">{t(side === "receivable" ? "payment.button" : "business.bills.pay")}</Link>}
    </>}>
      <span className="block font-medium wrap-anywhere">{label}</span>
      <span className="block text-sm text-ink-2 wrap-anywhere">
        {group.count > 1 && <>{t("cards.count", { count: group.count })} · </>}
        <Due dueDate={group.dueDate} late={group.late} t={t} />
      </span>
    </Line>
  );
}

/** The same rows as a table, on Shitjet and Shpenzimet. `nameHref` leads to the partner's page. */
export function OpenGroups({ groups, side, t, act, nameHref }: {
  groups: OpenGroup[]; side: Side; t: T; act?: boolean; nameHref?: (group: OpenGroup) => string | null;
}) {
  return (
    <ListTable columns={`minmax(0, 1fr) 7rem 8rem 8rem${act ? " 5rem" : ""}`} heads={[
      t("export.partner"), "", t("firm.requests.due"), { label: t("export.statement.amount"), right: true }, ...(act ? [""] : []),
    ]}>
      {groups.map((group) => {
        const label = itemLabel(group.first, side, t);
        const href = act ? actionHref(group.first, side) : null;
        const partner = nameHref?.(group);
        return (
          <ListRow key={group.key}>
            <ListCell kind="main">{partner ? <Link href={partner} className="text-link underline">{label}</Link> : label}</ListCell>
            <ListCell>{group.count > 1 && t("cards.count", { count: group.count })}</ListCell>
            <ListCell label={group.dueDate ? t("firm.requests.due") : undefined}>
              {group.dueDate ? <DueDate date={group.dueDate} late={group.late} t={t} /> : t("cards.age.noDate")}
            </ListCell>
            <ListCell kind="amount"><Eur value={group.amount} /></ListCell>
            {act && <ListCell kind="link">{href && <Link href={href} className="font-medium text-link underline"
              aria-label={t(side === "receivable" ? "cards.collectFrom" : "cards.payTo", { name: label })}>
              {t(side === "receivable" ? "payment.button" : "business.bills.pay")}
            </Link>}</ListCell>}
          </ListRow>
        );
      })}
    </ListTable>
  );
}

function ForecastLines({ title, items, side, today, t }: { title: string; items: OpenItem[]; side: Side; today: string; t: T }) {
  const row = (item: OpenItem) => (
    <Line key={item.key} aside={<Eur value={item.amount} />}>
      <span className="block wrap-anywhere">{itemLabel(item, side, t)}</span>
      <span className="block text-[13px] text-ink-2 wrap-anywhere">
        {item.number && <>{item.number} · </>}<Due dueDate={item.dueDate} late={isLate(item, today)} t={t} />
      </span>
    </Line>
  );
  const rest = items.slice(FORECAST_TOP);
  return (
    <div className="mt-4">
      <h3 className="flex items-baseline justify-between gap-3 border-b border-rule pb-1.5 text-sm font-medium">
        {title} <Eur value={side === "receivable" ? sumItems(items) : -sumItems(items)} />
      </h3>
      {items.length > 0 && <ul className="divide-y divide-rule text-sm">{items.slice(0, FORECAST_TOP).map(row)}</ul>}
      {rest.length > 0 && <Disclosure label={t("cards.more", { count: rest.length, amount: formatMoney(sumItems(rest)) })}>
        <ul className="divide-y divide-rule">{rest.map(row)}</ul>
      </Disclosure>}
    </div>
  );
}

function CashCard({ open, t }: { open: OpenAmounts; t: T }) {
  const id = useId();
  const forecast = open.cash === null ? null : cashForecast(open.cash, open.receivables, open.payables, open.today);
  const known = forecast !== null && forecast.moneyIn.length + forecast.moneyOut.length > 0;
  const leftOut = forecast && ([["cards.cash.leftOutIn", forecast.leftOutIn], ["cards.cash.leftOutOut", forecast.leftOutOut]] as const)
    .filter(([, amount]) => amount > ZERO);
  return (
    <section aria-labelledby={id} className={CARD}>
      <CardTitle id={id}>{t("cards.cash.title")}</CardTitle>
      {forecast === null ? <p className="mt-2 text-sm text-ink-2">{t("data.unavailable")}</p> : <>
        <p className="mb-3 text-[13px] text-ink-2">
          {known ? t("cards.cash.estimate", { date: formatDate(forecast.until) }) : t("cards.cash.noData")}
        </p>
        {known && <Eur value={forecast.result} className={`${BIG} ${forecast.result < ZERO ? "text-bad" : ""}`} />}
        {known && forecast.result < ZERO && <p className="mt-2 text-sm text-bad">{t("cards.cash.short")}</p>}
        {known && forecast.lateIn > ZERO && <p className="mt-2 text-sm text-ink-2">
          {t("cards.cash.late", { amount: formatMoney(forecast.lateIn), rest: formatMoney(forecast.result - forecast.lateIn) })}
        </p>}
        <p className="mt-4 flex items-baseline justify-between gap-3 text-sm font-medium">
          {t("cards.cash.now")} <Eur value={forecast.cash} />
        </p>
        {known && <>
          <ForecastLines title={t("cards.cash.in")} items={forecast.moneyIn} side="receivable" today={open.today} t={t} />
          <ForecastLines title={t("cards.cash.out")} items={forecast.moneyOut} side="payable" today={open.today} t={t} />
        </>}
        {leftOut?.map(([key, amount]) => <p key={key} className="mt-3 text-[13px] text-ink-2">{t(key, { amount: formatMoney(amount) })}</p>)}
      </>}
    </section>
  );
}

const abs = (value: bigint) => (value < ZERO ? -value : value);
const signed = (value: bigint) => `${value > ZERO ? "+" : ""}${formatMoney(value)}`;

/** What changed in the last month of the trend against the one before it, in one sentence. */
export function trendSentence(trend: Trend, t: T): string {
  const [before, last] = trend.slice(-2);
  if (!last) return t("cards.trend.first");
  const change = last.profit - before.profit;
  const months = { month: monthName(t, last.period), previous: monthName(t, before.period) };
  if (change === ZERO) return t("cards.trend.same", months);
  return t(change > ZERO ? "cards.trend.up" : "cards.trend.down", {
    ...months, amount: formatMoney(abs(change)), income: signed(last.income - before.income), expenses: signed(last.expenses - before.expenses),
  });
}

function TrendCard({ trend, reportsHref, t }: { trend: Trend; reportsHref: string; t: T }) {
  const id = useId();
  const highest = trend.reduce((max, { profit }) => (abs(profit) > max ? abs(profit) : max), ZERO);
  const height = (value: bigint) => (highest === ZERO ? 0 : Math.max(2, Number((value * BigInt(BAR_PX * 10)) / highest) / 10));
  const [gain, loss] = [1, -1].map((sign) => trend.reduce((max, { profit }) => {
    const value = profit * BigInt(sign);
    return value > max ? value : max;
  }, ZERO));
  return (
    <section aria-labelledby={id} className={CARD}>
      <CardTitle id={id}>{t("cards.trend.title")}</CardTitle>
      <p className="mt-1 text-sm text-ink-2">{trendSentence(trend, t)}</p>
      {/* The picture of the profit column below; the numbers are the table. */}
      {highest > ZERO && <div aria-hidden="true" className="mt-4 grid gap-x-3" style={{ gridTemplateColumns: `repeat(${trend.length}, minmax(0, 1fr))` }}>
        {trend.map(({ period, profit }) => (
          <div key={period.id} className="min-w-0 text-center">
            {gain > ZERO && <div className="flex items-end justify-center" style={{ height: height(gain) }}>
              {profit > ZERO && <span className="w-3/5 rounded-t bg-link" style={{ height: height(profit) }} />}
            </div>}
            <div className="-mx-1.5 border-t border-rule-2" />
            {loss > ZERO && <div className="flex justify-center" style={{ height: height(loss) }}>
              {profit < ZERO && <span className="w-3/5 rounded-b bg-bad" style={{ height: height(-profit) }} />}
            </div>}
            <span className="mt-1 block text-xs text-ink-2">{monthName(t, period).slice(0, 3)}</span>
          </div>
        ))}
      </div>}
      <table className="mt-4 w-full text-[13px]">
        <caption className="sr-only">{t("cards.trend.title")}</caption>
        <thead><tr className="text-ink-2">
          <th scope="col" className="pb-1.5 text-left font-medium">{t("cards.trend.month")}</th>
          {(["revenue", "expenses", "profit"] as const).map((key) =>
            <th key={key} scope="col" className="pb-1.5 pl-2 text-right font-medium">{t(`business.figures.${key}`)}</th>)}
        </tr></thead>
        <tbody>{trend.map(({ period, income, expenses, profit }) => (
          <tr key={period.id} className="border-t border-rule align-top">
            <th scope="row" className="py-2 text-left"><MonthLink periodKey={periodKey(period)} href={reportsHref} label={monthName(t, period)} /></th>
            {[income, expenses, profit].map((value, i) => (
              <td key={i} className={`py-2 pl-2 text-right tabular-nums whitespace-nowrap ${i === 2 ? `font-medium ${value < ZERO ? "text-bad" : ""}` : ""}`}>
                {formatMoney(value)}
              </td>
            ))}
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function OpenSide({ side, open, act, month, lang, t }: {
  side: Side; open: OpenAmounts; act: boolean; month: string; lang: Lang; t: T;
}) {
  const id = useId();
  const owed = side === "receivable";
  const items = owed ? open.receivables : open.payables;
  const total = owed ? open.receivableTotal : open.payableTotal;
  const accounts = owed ? open.receivableAccounts : open.payableAccounts;
  const monthEnd = owed ? open.monthEnd.receivables : open.monthEnd.payables;
  const groups = groupItems(items, open.today);
  const rest = groups.slice(TOP);
  const late = lateAmount(items, open.today);
  const ages = aging(items, open.today);
  return (
    <section aria-labelledby={id} className="min-w-0">
      <CardTitle id={id}>{t(owed ? "business.owed.title" : "business.owe.title")}</CardTitle>
      <p className="mb-3 text-[13px] text-ink-2">{t("cards.today", { date: formatDate(open.today) })}</p>
      <Eur value={total} className={BIG} />
      {items.length === 0 ? <p className="mt-3 text-sm text-ink-2">{t(owed ? "business.owed.none" : "business.owe.none")}</p> : <>
        <p className={`mt-2 text-sm ${late > ZERO ? "font-medium text-bad" : "text-ink-2"}`}>
          {late > ZERO ? t("cards.lateTotal", { amount: formatMoney(late) }) : t("cards.noneLate")}
        </p>
        <ul className="mt-3 divide-y divide-rule border-t border-rule text-sm">
          {groups.slice(0, TOP).map((group) => <OpenGroupRow key={group.key} group={group} side={side} act={act} t={t} />)}
        </ul>
        {rest.length > 0 && <Disclosure label={t("cards.more", { count: rest.length, amount: formatMoney(sumItems(rest)) })}>
          <ul className="divide-y divide-rule">{rest.map((group) => <OpenGroupRow key={group.key} group={group} side={side} act={act} t={t} />)}</ul>
        </Disclosure>}
        <h3 className="mt-4 text-sm font-medium">{t("cards.age.title")}</h3>
        <dl className="mt-1 text-[13px]">
          {AGES.filter((age) => age !== "noDate" || ages.noDate !== ZERO).map((age) => (
            <div key={age} className="flex justify-between gap-3 py-1">
              <dt className="text-ink-2">{t(`cards.age.${age}`)}</dt><dd><Eur value={ages[age]} /></dd>
            </div>
          ))}
        </dl>
      </>}
      {accounts.length > 0 && <Disclosure label={t("cards.accounts")}>
        <AccountLines lines={accounts} lang={lang} />
        {!owed && open.vatToPay > ZERO && <p className="mt-1 flex justify-between gap-3">{t("cards.accounts.vat")} <Eur value={open.vatToPay} /></p>}
      </Disclosure>}
      {monthEnd !== sumItems(accounts) && <p className="mt-3 text-[13px] text-ink-2">
        {t(owed ? "cards.monthEnd.owed" : "cards.monthEnd.owe", { month, amount: formatMoney(monthEnd) })}
      </p>}
    </section>
  );
}

/** `act`: the user may collect and pay, so the open rows link to where that is done. Never on the CEO's page. */
export function DecisionCards({ open, trend, month, reportsHref, act = false, lang, t }: {
  open: OpenAmounts; trend: Trend; month: string; reportsHref: "/reports" | "/business-reports"; act?: boolean; lang: Lang; t: T;
}) {
  return (
    <div className="mt-(--gap-section) grid items-start gap-4 lg:grid-cols-2">
      <CashCard open={open} t={t} />
      <TrendCard trend={trend} reportsHref={reportsHref} t={t} />
      <div className={`${CARD} grid gap-x-10 gap-y-6 lg:col-span-2 lg:grid-cols-2`}>
        <OpenSide side="receivable" {...{ open, act, month, lang, t }} />
        <OpenSide side="payable" {...{ open, act, month, lang, t }} />
      </div>
    </div>
  );
}
