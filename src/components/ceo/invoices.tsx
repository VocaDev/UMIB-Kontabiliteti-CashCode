import { sumCents } from "../../lib/money";
import { getOwnerInvoices } from "../../modules/invoices/owner-queries";
import { invoiceStatus, todayInKosovo, type InvoiceStatus } from "../../modules/invoices/payment";
import { periodEnd } from "../../modules/periods/calendar";
import { getUninvoiced } from "../../modules/reports/cards-queries";
import { PeriodPage } from "../business/data-page";
import { itemLabel } from "../business/decision-cards";
import { formatDate } from "../business/i18n";
import { Disclosure, Eur, List, Note, PageHeader, Row, Section, Tile, Tiles } from "../business/parts";
import { buttonClass } from "../ui/Button";
import { CONTROL } from "../ui/Field";
import { StatusTag, type Tone } from "../ui/StatusTag";
import { TabNav } from "./tab-nav";

const TONES: Record<InvoiceStatus, Tone> = { open: "info", partlyPaid: "warn", paid: "ok" };
const tabs = ["sales", "purchases"] as const;
const statuses = ["all", "draft", "unpaid", "overdue"] as const;
const sorts = ["openFirst", "date", "number"] as const;
const amountFields = { net: "netTotal", vat: "vatTotal", total: "grossTotal", amountOpen: "amountOpen" } as const;
const figureOrder = ["amountOpen", "total", "vat", "net"] as const;

export function OwnerInvoicesScreen({ tab, filter, search, sortBy }: {
  tab?: string; filter?: string; search?: string; sortBy?: string;
} = {}) {
  const selected = tab === "purchases" ? "purchases" : "sales";
  const status = statuses.find((value) => value === filter) ?? "all";
  const sort = sorts.find((value) => value === sortBy) ?? "openFirst";
  const query = search?.trim() ?? "";
  const href = (tab: string, status: string) => {
    const params = new URLSearchParams({ tab });
    if (status !== "all") params.set("status", status);
    if (query) params.set("q", query);
    if (sort !== "openFirst") params.set("sort", sort);
    return `/invoices?${params}`;
  };
  return <PeriodPage titleKey="nav.invoices" render={async (context, { lang, t }) => {
    const side = selected === "sales" ? "receivable" : "payable";
    const [rows, uninvoiced] = await Promise.all([getOwnerInvoices(context, "throughPeriod"), getUninvoiced(context, side)]);
    const today = todayInKosovo();
    const lists = {
      sales: rows.filter((row) => row.kind === "sales"),
      purchases: rows.filter((row) => row.kind === "purchase"),
    };
    const needle = query.toLocaleLowerCase(lang);
    const matching = lists[selected].filter((row) => [row.number, row.partnerName].some((value) => value.toLocaleLowerCase(lang).includes(needle)));
    if (sort === "date") matching.sort((a, b) => b.issueDate.localeCompare(a.issueDate));
    if (sort === "number") matching.sort((a, b) => a.number.localeCompare(b.number, lang, { numeric: true }));
    const isUnpaid = (row: (typeof rows)[number]) => !row.draft && row.amountOpen > BigInt(0);
    const isOverdue = (row: (typeof rows)[number]) => isUnpaid(row) && !!row.dueDate && row.dueDate < today;
    const byStatus = {
      all: matching,
      draft: matching.filter((row) => row.draft),
      unpaid: matching.filter(isUnpaid),
      overdue: matching.filter(isOverdue),
    };
    const visible = byStatus[status];
    const posted = visible.filter((row) => !row.draft);
    const hasDrafts = visible.length > posted.length;
    const columns = (["net", "vat", "total", "amountOpen"] as const).map((label) => ({
      key: amountFields[label],
      label: t(label === "net" ? "business.sales.noVat" : `ceo.invoices.${label}`),
    }));
    const statusLabel = t("ceo.invoices.status");
    return <>
      <div className="[&>header]:mb-2">
        <PageHeader title={t("nav.invoices")} lede={t("ceo.invoices.lede", { date: formatDate(periodEnd(context.period)) })} />
        <Tiles>
          {figureOrder.map((label) => <Tile key={label} label={t(`ceo.invoices.${label}`)}
            value={sumCents(posted.flatMap((row) => row[amountFields[label]] ?? []))} />)}
        </Tiles>
        <p className="mt-2 text-[13px] tabular-nums text-ink-3">
          {t("ceo.invoices.figuresCaption", { tab: t(`ceo.invoices.${selected}`), count: posted.length })}
        </p>
      </div>
      <div className="mt-(--gap-section) text-sm font-medium">
        <TabNav label={t("ceo.invoices.tabs")} items={tabs.map((key) => ({
          href: href(key, "all"), label: t(`ceo.invoices.${key}`), count: lists[key].length,
          current: selected === key ? "page" : undefined,
        }))} />
      </div>
      <form action="/invoices" method="get" className="mt-3 flex flex-col gap-2 md:flex-row md:items-end">
        <input type="hidden" name="tab" value={selected} />
        <input type="hidden" name="status" value={status} />
        <label className="min-w-0 text-[13px] text-ink-2 md:flex-1">
          {t("ceo.invoices.search")}
          <input name="q" type="search" defaultValue={query} className={`${CONTROL} mt-1 block min-w-0 border-input text-sm`} />
        </label>
        <label className="min-w-0 text-[13px] text-ink-2 md:flex-1">
          {t("ceo.invoices.sortBy")}
          <select name="sort" defaultValue={sort} className={`${CONTROL} mt-1 block min-w-0 border-input text-sm`}>
            {sorts.map((key) => <option key={key} value={key}>{t(`ceo.invoices.sort.${key}`)}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonClass("soft")}>{t("ceo.invoices.searchButton")}</button>
      </form>
      <div className="mt-3 text-[13px]">
        <TabNav label={t("ceo.invoices.filters")} items={statuses.map((key) => ({
          href: href(selected, key), label: t(`ceo.invoices.filter.${key}`), count: byStatus[key].length,
          current: key === status ? "true" : undefined,
        }))} />
      </div>
      {visible.length === 0 ? <p className="mt-3 text-sm text-ink-2">
        {t(lists[selected].length ? "ceo.invoices.noMatches" : "ceo.invoices.none")}
      </p> : (
        <div className="mt-3 rounded-(--r-lg) border-rule-2 md:border"><table role="table" aria-label={t(`ceo.invoices.${selected}`)} className="block w-full text-sm md:table [&_tr>*:first-child]:md:pl-4 [&_tr>*:last-child]:md:pr-4">
          <thead role="rowgroup" className="bg-head text-[13px] text-ink-2 max-md:sr-only [&_th]:py-1.5 [&_th]:font-medium [&_th:first-child]:rounded-tl-(--r-lg) [&_th:last-child]:rounded-tr-(--r-lg)">
            <tr role="row" className="border-b border-rule-2 text-left">
              <th role="columnheader" scope="col" className="pr-3">{t("ceo.invoices.partner")}</th>
              <th role="columnheader" scope="col" className="pr-3">{statusLabel}</th>
              {columns.map(({ key, label }) => (
                <th key={key} role="columnheader" scope="col" className="pl-3 text-right">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block md:table-row-group">
            {visible.map((row) => {
              const paymentStatus = row.draft ? null : invoiceStatus(row);
              return (
                <tr key={row.id} role="row" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-b border-rule py-2.5 last:border-b-0 md:table-row">
                  <th role="rowheader" scope="row"
                    className="col-start-1 row-start-1 min-w-0 text-left font-medium wrap-anywhere md:py-1.5 md:pr-3 md:align-top">
                    {row.partnerName}
                    <span className="block text-[13px] font-normal text-ink-3">{row.number} · {formatDate(row.issueDate)}</span>
                  </th>
                  <td role="cell" className="col-span-2 flex items-start justify-between gap-3 md:table-cell md:py-1.5 md:pr-3 md:align-top">
                    <span aria-hidden className="text-[13px] text-ink-3 md:hidden">{statusLabel}</span>
                    <div className="text-right md:text-left">
                      {paymentStatus === null ? <StatusTag tone="warn">{t("ceo.invoices.draft")}</StatusTag>
                        : <StatusTag tone={TONES[paymentStatus]}>{t(`invoiceList.status.${paymentStatus}`)}</StatusTag>}
                      <div className="flex flex-wrap items-center justify-end gap-x-2 text-[13px] text-ink-3 md:justify-start">
                        <span>{row.dueDate ? t("ceo.invoices.due", { date: formatDate(row.dueDate) }) : t("ceo.invoices.noDue")}</span>
                        {isOverdue(row) && <StatusTag tone="bad">{t("ceo.invoices.overdue")}</StatusTag>}
                      </div>
                    </div>
                  </td>
                  {columns.map(({ key, label }) => (
                    <td key={key} role="cell" className={`text-right tabular-nums md:table-cell md:py-1.5 md:pl-3 md:align-top ${
                      key === "amountOpen"
                        ? "col-start-2 row-start-1 flex flex-col-reverse items-end justify-end font-medium"
                        : "col-span-2 flex justify-between gap-3"
                    }`}>
                      <span aria-hidden className="text-[13px] font-normal text-ink-3 md:hidden">{label}</span>
                      <Eur value={row[key]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table></div>
      )}
      {(hasDrafts || status === "draft") && <p className="mt-2 text-sm text-ink-3">
        {t("ceo.invoices.draftsExcluded")} {t("ceo.invoices.draftAmounts")}
      </p>}
      {uninvoiced.length > 0 && (status === "all" || status === "unpaid") && !query && (
        <Section title={t("cards.uninvoiced.title")} count={uninvoiced.length}>
          <p className="mb-3 text-sm text-ink-2">{t(`cards.uninvoiced.${side}`, { date: formatDate(today) })}</p>
          <List>{uninvoiced.map((row) => <Row key={row.key} aside={<Eur value={row.amount} />}>
            <span className="font-medium wrap-anywhere">{itemLabel(row, side, t)}</span>
          </Row>)}</List>
        </Section>
      )}
      <Note>{t("ceo.invoices.journalNote")}</Note>
      <Disclosure label={t("ceo.invoices.missingNumber")}>
        <ul className="list-disc space-y-1 pl-4">
          <li>{t("ceo.invoices.missingNumber.manual")}</li>
          <li>{t("ceo.invoices.missingNumber.cancelled")}</li>
          <li>{t("ceo.invoices.missingNumber.later")}</li>
        </ul>
      </Disclosure>
    </>;
  }} />;
}
