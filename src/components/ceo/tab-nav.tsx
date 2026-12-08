import { ScrollableTabNav } from "./scrollable-tab-nav";

type TabItem = { href: string; label: string; count?: number; current?: "page" | "true" };

export function TabNav({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <ScrollableTabNav label={label}>
      <div className="relative flex w-max min-w-full flex-nowrap gap-x-4 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-0 before:border-b before:border-rule">
        {items.map(({ href, label, count, current }) => (
          <a key={href} href={href} aria-current={current}
            className="relative inline-flex min-h-10 shrink-0 items-center gap-1 border-b-2 border-transparent whitespace-nowrap text-ink-2 hover:text-ink focus-visible:outline-offset-[-2px] aria-[current]:border-ink aria-[current]:text-ink">
            {label}
            {count !== undefined && <span className="tabular-nums text-ink-3">· {count}</span>}
          </a>
        ))}
      </div>
    </ScrollableTabNav>
  );
}
