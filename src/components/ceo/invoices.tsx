import { sumCents } from "../../lib/money";
import { getOwnerInvoices } from "../../modules/invoices/owner-queries";
import { invoiceStatus, todayInKosovo, type InvoiceStatus } from "../../modules/invoices/payment";
import { periodEnd } from "../../modules/periods/calendar";
import { PeriodPage } from "../business/data-page";
import { formatDate } from "../business/i18n";
import { List, PageHeader } from "../business/parts";
import { StatusTag, type Tone } from "../ui/StatusTag";
import { MoneyFields } from "./money-fields";

const TONES: Record<InvoiceStatus, Tone> = { open: "info", partlyPaid: "warn", paid: "ok" };
const tabs = ["sales", "purchases"] as const;
const statuses = ["all", "draft", "unpaid", "overdue"] as const;
const sorts = ["openFirst", "date", "number"] as const;
const amounts = ["net", "vat", "total", "amountOpen"] as const;
const activeStyle = "rounded-(--r) px-3 py-2 text-sm font-medium text-link underline aria-[current]:bg-soft aria-[current]:text-ink";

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
    const rows = await getOwnerInvoices(context, "throughPeriod");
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
    const values = (row: (typeof rows)[number]) => [row.netTotal, row.vatTotal, row.grossTotal, row.amountOpen];
    const fields = (values: (bigint | null)[]) => amounts.map((key, index) => ({ label: t(`ceo.invoices.${key}`), value: values[index] }));
    return <>
      <PageHeader title={t("nav.invoices")} lede={t("ceo.invoices.lede", { date: formatDate(periodEnd(context.period)) })} />
      <p className="mb-4 text-sm text-ink-2">{t("ceo.invoices.journalNote")}</p>
      <nav aria-label={t("ceo.invoices.tabs")} className="mb-4 flex flex-wrap gap-2">
        {tabs.map((key) => <a key={key} href={href(key, "all")} aria-current={selected === key ? "page" : undefined} className={activeStyle}>
          {t(`ceo.invoices.${key}`)} · {lists[key].length}
        </a>)}
      </nav>
      <form action="/invoices" method="get" className="mb-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="tab" value={selected} />
        <input type="hidden" name="status" value={status} />
        <label className="min-w-0 flex-1 basis-48 text-sm text-ink-2">
          {t("ceo.invoices.search")}
          <input name="q" type="search" defaultValue={query} className="mt-1 block w-full min-w-0 rounded-(--r) border border-rule bg-soft px-3 py-2 text-ink" />
        </label>
        <label className="min-w-0 flex-1 basis-32 text-sm text-ink-2">
          {t("ceo.invoices.sortBy")}
          <select name="sort" defaultValue={sort} className="mt-1 block w-full min-w-0 rounded-(--r) border border-rule bg-soft px-3 py-2 text-ink">
            {sorts.map((key) => <option key={key} value={key}>{t(`ceo.invoices.sort.${key}`)}</option>)}
          </select>
        </label>
        <button type="submit" className="rounded-(--r) bg-soft px-3 py-2 text-sm font-medium text-ink">{t("ceo.invoices.searchButton")}</button>
      </form>
      <nav aria-label={t("ceo.invoices.filters")} className="mb-4 flex flex-wrap gap-2">
        {statuses.map((key) => <a key={key} href={href(selected, key)} aria-current={key === status ? "true" : undefined} className={activeStyle}>
          {t(`ceo.invoices.filter.${key}`)} · {byStatus[key].length}
        </a>)}
      </nav>
      {visible.length === 0 && <p className="mb-3 text-ink-2">{t(lists[selected].length ? "ceo.invoices.noMatches" : "ceo.invoices.none")}</p>}
      <List>{visible.map((row) => {
        const status = row.draft ? null : invoiceStatus(row);
        return <li key={row.id} className="min-w-0 p-4">
          <p className="font-medium wrap-anywhere">{row.partnerName}</p>
          <p className="text-sm text-ink-2 wrap-anywhere">{row.number} · {formatDate(row.issueDate)} · {t(
            row.kind === "sales" ? "ceo.invoices.salesInvoice" : "ceo.invoices.purchaseInvoice",
          )}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
            {status === null ? <StatusTag tone="warn">{t("ceo.invoices.draft")}</StatusTag>
              : <StatusTag tone={TONES[status]}>{t(`invoiceList.status.${status}`)}</StatusTag>}
            <span className="wrap-anywhere">
              {row.dueDate ? t("ceo.invoices.due", { date: formatDate(row.dueDate) }) : t("ceo.invoices.noDue")}
              {isOverdue(row) &&
                <> · <span className="text-warn">{t("ceo.invoices.overdue")}</span></>}
            </span>
          </p>
          <MoneyFields fields={fields(values(row))} />
        </li>;
      })}
        {status !== "draft" && <li className="rounded-(--r-lg) bg-soft p-4">
          <p className="font-semibold">{t("ceo.invoices.totals", { count: posted.length })}</p>
          <MoneyFields fields={fields(amounts.map((_, index) => sumCents(posted.flatMap((row) => values(row)[index] ?? []))))} />
        </li>}
      </List>
      {(hasDrafts || status === "draft") && <p className="mt-2 text-sm text-ink-2">
        {t("ceo.invoices.draftsExcluded")} {t("ceo.invoices.draftAmounts")}
      </p>}
    </>;
  }} />;
}
