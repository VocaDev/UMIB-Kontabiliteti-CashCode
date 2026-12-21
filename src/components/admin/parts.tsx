// Building blocks of the platform admin pages (#243). The pages are read from the database one page at a
// time, so the table has no sorting: it would sort only the rows on the screen.
import Link from "next/link";
import type { ReactNode } from "react";
import type { T } from "@/components/business/i18n";
import { LinkButton } from "@/components/business/parts";
import { Button, buttonClass } from "@/components/ui";

const KOSOVO = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short", timeStyle: "short" });

/** A moment in Kosovo time, as 15.12.2026 09:41. */
export function formatMoment(iso: string): string {
  const [date, time] = KOSOVO.format(new Date(iso)).split(" ");
  return `${date.split("-").reverse().join(".")} ${time}`;
}

/** The day of a moment in Kosovo time, as 15.12.2026. */
export const formatDay = (iso: string) => formatMoment(iso).split(" ")[0];

type Column<R> = { header: string; cell: (row: R) => ReactNode; number?: boolean };

/**
 * A table on a wide screen. On a phone each row is a block with its labels beside the values, so nothing
 * scrolls sideways. The roles are written out because a block row loses the table's own.
 */
export function AdminTable<R>({ caption, columns, rows, rowKey, empty }: {
  caption: string; columns: Column<R>[]; rows: R[]; rowKey: (row: R) => string; empty: string;
}) {
  if (!rows.length) return <p className="rounded-(--r-lg) border border-rule-2 px-4 py-8 text-center text-ink-2">{empty}</p>;
  return (
    <div className="rounded-(--r-lg) border border-rule-2">
    <table role="table" className="block w-full border-collapse text-sm md:table [&_th:first-child]:rounded-tl-(--r-lg) [&_th:last-child]:rounded-tr-(--r-lg)">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row">
          {columns.map((column) => (
            <th key={column.header} role="columnheader" scope="col"
              className={`border-b border-rule-2 bg-head px-4 py-1.5 text-[13px] font-medium whitespace-nowrap text-ink-2 ${column.number ? "text-right" : "text-left"}`}>
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {rows.map((row) => (
          <tr key={rowKey(row)} role="row" className="border-b border-rule max-md:flex max-md:flex-col max-md:gap-1.5 max-md:px-4 max-md:py-2.5 last:border-b-0 md:hover:bg-hover">
            {columns.map((column, i) => (
              <td key={column.header} role="cell"
                className={`min-w-0 wrap-anywhere max-md:has-[>div:empty]:hidden md:px-4 md:py-1.5 ${i ? "max-md:flex max-md:items-baseline max-md:justify-between max-md:gap-4" : ""} ${column.number ? "tabular-nums md:text-right" : ""}`}>
                {i > 0 && <span aria-hidden="true" className="shrink-0 text-ink-3 md:hidden">{column.header}</span>}
                <div className={i ? "min-w-0 max-md:text-right" : ""}>{column.cell(row)}</div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

/** The main line of a row and a quiet line under it. */
export function TwoLines({ title, sub }: { title: string; sub?: string | null }) {
  return (
    <>
      <span className="block font-medium">{title}</span>
      {sub && <span className="block text-[13px] text-ink-2">{sub}</span>}
    </>
  );
}

/** A page's address with the filters that are set. Page 1 isn't written. */
export function pageHref(path: string, params: Record<string, string | null>, page = 1): string {
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
  if (page > 1) query.set("page", String(page));
  return query.size ? `${path}?${query}` : path;
}

export function Pager({ path, params = {}, page, more, t }: {
  path: string; params?: Record<string, string | null>; page: number; more: boolean; t: T;
}) {
  if (page === 1 && !more) return null;
  return (
    <nav aria-label={t("admin.pages")} className="mt-4 flex flex-wrap items-center gap-3 text-sm text-ink-2">
      {page > 1 && <LinkButton href={pageHref(path, params, page - 1)}>{t("admin.previous")}</LinkButton>}
      <span>{t("admin.page", { page })}</span>
      {more && <LinkButton href={pageHref(path, params, page + 1)}>{t("admin.next")}</LinkButton>}
    </nav>
  );
}

/** Filters kept in the URL: a plain GET form, so the back button and a shared link work. A new filter starts on page 1. */
export function FilterForm({ path, label, submit, active, children, t }: {
  path: string; label: string; submit: string; active: boolean; children: ReactNode; t: T;
}) {
  return (
    <form action={path} method="get" role="search" aria-label={label} className="mt-6 mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      {children}
      <div className="flex gap-2">
        <Button type="submit">{submit}</Button>
        {active && <Link href={path} className={buttonClass("ghost")}>{t("admin.clear")}</Link>}
      </div>
    </form>
  );
}
