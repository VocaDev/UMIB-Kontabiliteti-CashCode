type TabItem = { href: string; label: string; count?: number; current?: "page" | "true" };

export function TabNav({ label, items }: { label: string; items: TabItem[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-4 border-b border-rule">
      {items.map(({ href, label, count, current }) => (
        <a key={href} href={href} aria-current={current}
          className="inline-flex min-h-10 items-center gap-1 border-b-2 border-transparent text-ink-2 hover:text-ink aria-[current]:border-ink aria-[current]:text-ink">
          {label}
          {count !== undefined && <span className="tabular-nums text-ink-3">· {count}</span>}
        </a>
      ))}
    </nav>
  );
}
