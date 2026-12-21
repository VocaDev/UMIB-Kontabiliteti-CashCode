"use client";

import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "./Button";

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: "left" | "right";
  /** Makes the column sortable. Return a comparable value (an ISO date, cents, a name). */
  sortValue?: (row: T) => string | number | bigint;
};

/** All text comes in as props, so the table works with the translation files. */
export type DataTableLabels = { empty: string; loading: string; error: string; retry: string };

type DataTableProps<T> = {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  labels: DataTableLabels;
  state?: "ready" | "loading" | "error";
  /** Totals by column key. The first column shows `totalsLabel` unless it has its own total. */
  totals?: Record<string, ReactNode>;
  totalsLabel?: string;
  onRowOpen?: (row: T) => void;
  onRetry?: () => void;
  /** Any CSS height, e.g. "420px". Header and totals stay visible while the rows scroll. */
  maxHeight?: string;
};

type Sort = { key: string; dir: "asc" | "desc" } | null;

const collator = new Intl.Collator("sq", { numeric: true });
const compare = (a: string | number | bigint, b: string | number | bigint) =>
  typeof a === "string" && typeof b === "string"
    ? collator.compare(a, b)
    : (a as number) < (b as number)
      ? -1
      : (a as number) > (b as number)
        ? 1
        : 0;

export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowId,
  labels,
  state = "ready",
  totals,
  totalsLabel,
  onRowOpen,
  onRetry,
  maxHeight,
}: DataTableProps<T>) {
  const uid = useId();
  const [sort, setSort] = useState<Sort>(null);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!sort || !col?.sortValue) return rows;
    const get = col.sortValue;
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => sign * compare(get(a), get(b)));
  }, [rows, columns, sort]);

  const current = Math.min(active, Math.max(sorted.length - 1, 0));
  const rowDomId = (i: number) => `${uid}-r${i}`;

  function cycleSort(key: string) {
    setSort((s) =>
      s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null,
    );
  }

  function move(next: number) {
    setActive(next);
    requestAnimationFrame(() =>
      document.getElementById(rowDomId(next))?.scrollIntoView({ block: "nearest" }),
    );
  }

  function onKeyDown(e: KeyboardEvent<HTMLTableElement>) {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const last = sorted.length - 1;
    if (last < 0) return;
    if (e.key === "j" || e.key === "ArrowDown") {
      e.preventDefault();
      move(Math.min(current + 1, last));
    } else if (e.key === "k" || e.key === "ArrowUp") {
      e.preventDefault();
      move(Math.max(current - 1, 0));
    } else if (e.key === "Home") {
      e.preventDefault();
      move(0);
    } else if (e.key === "End") {
      e.preventDefault();
      move(last);
    } else if (e.key === "Enter" && onRowOpen) {
      e.preventDefault();
      onRowOpen(sorted[current]);
    }
  }

  const alignCls = (c: Column<T>) => (c.align === "right" ? "text-right tabular-nums" : "text-left");
  const cols = columns.length;
  const showTotals = state === "ready" && sorted.length > 0 && !!totals;

  return (
    // On a phone the table scrolls inside its own box, and the first column stays in view.
    <div className="isolate max-w-full min-w-0 overflow-auto" style={{ maxHeight }}>
      <table
        role="grid"
        tabIndex={0}
        aria-busy={state === "loading"}
        aria-activedescendant={focused && state === "ready" && sorted.length ? rowDomId(current) : undefined}
        onKeyDown={onKeyDown}
        onFocus={(e) => e.target === e.currentTarget && setFocused(true)}
        onBlur={(e) => e.target === e.currentTarget && setFocused(false)}
        className="w-full border-collapse text-sm"
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c, i) => {
              const sortable = !!c.sortValue;
              const dir = sort?.key === c.key ? sort.dir : null;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}
                  className={`sticky top-0 ${i === 0 ? "left-0 z-20" : "z-10"} whitespace-nowrap border-b border-rule-2 bg-head px-3 py-1.5 text-[13px] font-medium text-ink-2 ${alignCls(c)}`}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => cycleSort(c.key)}
                      className={`inline-flex items-center gap-1 ${c.align === "right" ? "flex-row-reverse" : ""}`}
                    >
                      {c.header}
                      <span aria-hidden className={dir ? "text-ink" : "text-ink-3"}>
                        {dir === "asc" ? "▲" : dir === "desc" ? "▼" : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {state === "loading" &&
            Array.from({ length: 5 }, (_, i) => (
              <tr key={i} className="border-b border-rule" style={{ height: "var(--row)" }}>
                {columns.map((c) => (
                  <td key={c.key} className="px-3">
                    <div className={`h-3 w-3/4 animate-pulse rounded bg-soft-2 ${c.align === "right" ? "ml-auto" : ""}`} />
                  </td>
                ))}
              </tr>
            ))}
          {state === "error" && (
            <tr>
              <td colSpan={cols} className="px-3 py-10 text-center">
                <div role="alert" className="flex flex-col items-center gap-3 text-bad">
                  <span>{labels.error}</span>
                  {onRetry && <Button onClick={onRetry}>{labels.retry}</Button>}
                </div>
              </td>
            </tr>
          )}
          {state === "ready" && sorted.length === 0 && (
            <tr>
              <td colSpan={cols} className="px-3 py-10 text-center text-ink-3">
                {labels.empty}
              </td>
            </tr>
          )}
          {state === "ready" &&
            sorted.map((row, i) => {
              const isActive = focused && i === current;
              return (
                <tr
                  key={getRowId(row)}
                  id={rowDomId(i)}
                  aria-selected={isActive}
                  onClick={() => {
                    setActive(i);
                    onRowOpen?.(row);
                  }}
                  className={`border-b border-rule ${onRowOpen ? "cursor-pointer" : ""} ${isActive ? "bg-sel" : "bg-bg hover:bg-hover"}`}
                  style={{ height: "var(--row)" }}
                >
                  {columns.map((c, ci) => (
                    <td key={c.key} className={`px-3 ${ci === 0 ? "sticky left-0 z-1 bg-inherit" : ""} ${alignCls(c)}`}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
        </tbody>
        {showTotals && (
          <tfoot>
            <tr>
              {columns.map((c, i) => (
                <td
                  key={c.key}
                  className={`sticky bottom-0 ${i === 0 ? "left-0 z-20" : ""} border-t border-rule-2 bg-bg px-3 py-2 font-medium ${alignCls(c)}`}
                >
                  {totals?.[c.key] ?? (i === 0 ? totalsLabel : null)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {state === "loading" && (
        <p role="status" className="sr-only">
          {labels.loading}
        </p>
      )}
    </div>
  );
}
