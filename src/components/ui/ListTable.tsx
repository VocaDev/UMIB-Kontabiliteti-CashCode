import type { CSSProperties, ReactNode } from "react";

/** A heading over a column. `right` for a column of money. */
export type ListHead = string | { label: string; right?: boolean };

/**
 * A list that reads as a table: one heading line, then every row on the same columns. It stays a `ul` of `li`, so a
 * screen reader reads each row as one thing, and the headings are repeated inside the cells for it (`ListCell`).
 * Where there is no room (a phone, half a page) the heading line goes and a row becomes a small block: the name and
 * the amount on the first line, the rest under it. `wide` is for a table with many columns, which needs more room.
 * The size is the list's own, not the screen's: see the `lt` variant in globals.css.
 */
export function ListTable({ columns, heads, wide = false, children }: {
  /** A CSS `grid-template-columns` value. Give every column a fixed or `minmax(0, …fr)` width, so the rows line up. */
  columns: string; heads: ListHead[]; wide?: boolean; children: ReactNode;
}) {
  return (
    <div className={`${wide ? "@container/ltw" : "@container/lt"} min-w-0 rounded-(--r-lg) border border-rule-2`}
      style={{ "--cols": columns } as CSSProperties}>
      <div aria-hidden className="hidden min-h-[34px] items-end gap-x-4 rounded-t-(--r-lg) border-b border-rule-2 bg-head px-4 py-1.5 text-[13px] leading-tight font-medium text-ink-2 lt:grid lt:grid-cols-(--cols)">
        {heads.map((head, i) => typeof head === "string" ? <span key={i}>{head}</span>
          : <span key={i} className={head.right ? "text-right" : undefined}>{head.label}</span>)}
      </div>
      <ul className="divide-y divide-rule">{children}</ul>
    </div>
  );
}

export function ListRow({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <li id={id} className="flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm lt:grid lt:grid-cols-(--cols) lt:items-center lt:min-h-9 lt:gap-x-4 lt:py-1.5">
      {children}
    </li>
  );
}

const CELL = {
  /** The name of the row: first, and as wide as the phone lets it beside the amount. */
  main: "min-w-0 grow basis-[calc(100%-9rem)] font-medium wrap-anywhere",
  /** The same for a row without a figure: a line of its own on a phone. */
  title: "min-w-0 basis-full font-medium wrap-anywhere",
  /** The figure of the row, on the right in both layouts. */
  amount: "shrink-0 grow-0 basis-[8.25rem] text-right font-medium",
  /** Everything else: one after the other under the name on a phone. */
  meta: "order-1 min-w-0 text-[13px] text-ink-2 wrap-anywhere empty:hidden lt:order-none lt:text-sm lt:empty:block",
  /** A column of money that isn't the row's figure. */
  money: "order-1 min-w-0 text-[13px] text-ink-2 empty:hidden lt:order-none lt:text-right lt:text-sm lt:empty:block",
  /** The row's buttons and links. */
  actions: "order-2 mt-1 flex basis-full flex-wrap items-center gap-2 empty:hidden lt:order-none lt:mt-0 lt:justify-end lt:empty:block",
  /** One link: at the end of the row in both layouts. */
  link: "order-2 ml-auto text-[13px] empty:hidden lt:order-none lt:ml-0 lt:text-right lt:text-sm lt:empty:block",
  /** What opens under the row, or a message about it: the whole width. */
  full: "order-3 min-w-0 basis-full empty:hidden lt:col-span-full",
} as const;

/** `label` is the column's heading: written before the value on a phone, and read out by a screen reader in the table. */
export function ListCell({ kind = "meta", label, className = "", children }: {
  kind?: keyof typeof CELL; label?: string; className?: string; children?: ReactNode;
}) {
  const empty = children === undefined || children === null || children === false;
  return (
    <div className={`${CELL[kind]} ${className}`}>
      {label && !empty && <span className="font-normal lt:sr-only">{label} </span>}
      {children}
    </div>
  );
}
