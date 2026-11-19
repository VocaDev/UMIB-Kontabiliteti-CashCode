// Small building blocks shared by the own-business screens: cards and short lists,
// phone first (notes/product-spec.md, section 9). No text is written here; it comes in as props.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { Lang } from "@/components/shell/messages";
import { Button, Money } from "@/components/ui";
import type { Why as WhyData } from "@/lib/demo";
import type { AmountLine } from "@/modules/ledger/figures";
import type { T } from "./i18n";

// The currency symbol is the same in both languages, like the minus sign in MONEY_FORMAT.
// TODO: a currency option on <Money> (Albatriti, src/components/ui).
const EURO = "€";

export function Eur({ value, className = "" }: { value: bigint | null; className?: string }) {
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <Money value={value} />
      {" "}
      {value !== null && EURO}
    </span>
  );
}

export function PageHeader({ title, lede, children }: { title: string; lede?: string; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="shell-title">{title}</h1>
        {lede && <p className="shell-lede">{lede}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-8 min-w-0">
      <h2 id={id} className="mb-3 text-base font-semibold">
        {title}
        {count !== undefined && <span className="font-normal text-ink-2"> · {count}</span>}
      </h2>
      {children}
    </section>
  );
}

/** A bordered list of rows. Each row wraps on a phone instead of scrolling sideways. */
export function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">{children}</ul>;
}

export function Row({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4">
      <div className="min-w-0 flex-1 basis-56">{children}</div>
      {aside && <div className="shrink-0 text-right">{aside}</div>}
    </li>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
}

export function Tile({ label, value, sub }: { label: string; value: bigint | null; sub?: string }) {
  return (
    <div className="rounded-(--r-lg) border border-rule p-4">
      <div className="text-[13px] text-ink-2">{label}</div>
      <Eur value={value} className="mt-1 block text-xl font-medium" />
      {sub && <div className="mt-1 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

/** A note above the lists. Text on the grey background is ink-2, which keeps 4.5:1 contrast. */
export function Note({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  const bg = tone === "warn" ? "bg-warn-bg text-warn" : "bg-info-bg text-ink-2";
  return <p className={`mt-4 rounded-(--r-lg) px-4 py-3 text-sm ${bg}`}>{children}</p>;
}

/** "Pse?" and "Shpjego": they only read, so they work now. A native disclosure, no script needed. */
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="mt-2 text-sm">
      <summary className="w-fit cursor-pointer font-medium text-link">{label}</summary>
      <div className="mt-2 rounded-(--r) bg-info-bg p-3 text-ink-2">{children}</div>
    </details>
  );
}

/** A link that looks like a soft button, for moving to another page. */
export function LinkButton({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return (
    <Link href={href} className={`inline-flex h-9 items-center rounded-(--r) px-3.5 text-sm font-medium ${primary
      ? "bg-primary text-primary-ink hover:opacity-90" : "bg-soft text-ink hover:bg-soft-2"}`}>
      {children}
    </Link>
  );
}

/** The accounts behind a number, for "Shpjego": code, name in the user's language, amount. */
export function AccountLines({ lines, lang }: { lines: AmountLine[]; lang: Lang }) {
  return (
    <ul className="flex flex-col gap-1">
      {lines.map((line) => (
        <li key={line.accountCode} className="flex flex-wrap justify-between gap-x-3">
          <span className="min-w-0">
            {line.accountCode} {lang === "sq" ? line.nameSq : line.nameEn}
          </span>
          <Eur value={line.amount} />
        </li>
      ))}
    </ul>
  );
}

const WHY_KIND ={ rule: "business.why.rule", history: "business.why.history", confidence: "business.why.confidence" } as const;

export function Why({ why, text, t }: { why: WhyData; text: string; t: T }) {
  return (
    <Disclosure label={t("business.why")}>
      <b className="block text-ink">{t(WHY_KIND[why.kind])}</b>
      <span className="block">{text}</span>
      {why.confidence !== null && <span className="mt-1 block">{t("business.why.score", { value: why.confidence })}</span>}
      <small className="mt-1 block">{t("business.why.log")}</small>
    </Disclosure>
  );
}

/**
 * Buttons that would write data, disabled until the database is ready. A disabled button
 * always says why: the reason is written once, next to them, and each button points to it.
 */
export function DisabledActions({ labels, reason, primary = true }: { labels: string[]; reason: string; primary?: boolean }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {labels.map((label, i) => (
        <Button key={label} variant={primary && i === 0 ? "primary" : "soft"} disabled aria-describedby={id}>
          {label}
        </Button>
      ))}
      <span id={id} className="text-xs text-ink-2">
        {reason}
      </span>
    </div>
  );
}
