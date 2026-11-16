import type { ReactNode } from "react";
import Link from "next/link";
import { Icon, LogoMark } from "@/components/shell/icons";
import { translate } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { formatMoney } from "@/lib/money";
import { AuthTools } from "./auth-ui";
import "./auth.css";

// The frame of every auth page (#66): the form on the right, and from 1024 px a calm
// panel on the left with one real-looking journal entry, the thing Kontix is about.
export default async function AuthLayout({ children }: { children: ReactNode }) {
  const lang = await readLang();
  const t = (key: Parameters<typeof translate>[1]) => translate(lang, key);
  const amount = formatMoney("350.00");
  const none = formatMoney(null);

  return (
    <div className="auth flex min-h-dvh flex-1 bg-bg">
      <aside className="hidden w-[min(46%,600px)] flex-none flex-col border-r border-rule bg-side px-12 py-10 lg:flex">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 self-start rounded-(--r) text-[17px] font-semibold text-ink">
          <LogoMark />
          {t("app.name")}
        </Link>

        <div className="my-auto max-w-[420px] py-12">
          <h2 className="text-[28px] leading-[1.2] font-semibold tracking-[-0.01em] text-ink">{t("auth.panel.title")}</h2>
          <p className="mt-3 text-[15px] text-ink-2">{t("auth.panel.lede")}</p>

          <figure className="mt-10 overflow-hidden rounded-(--r-lg) border border-rule bg-bg" aria-hidden="true">
            <figcaption className="border-b border-rule bg-head px-4 py-2.5 text-xs font-medium text-ink-3">{t("auth.panel.entry")}</figcaption>
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-6 px-4 py-3 text-[13px] tabular-nums">
              <span className="pb-2 text-xs text-ink-3" />
              <span className="pb-2 text-right text-xs text-ink-3">{t("auth.panel.debit")}</span>
              <span className="pb-2 text-right text-xs text-ink-3">{t("auth.panel.credit")}</span>

              <span className="py-1.5 text-ink">
                <span className="mr-2 text-ink-3">6020</span>
                {t("auth.panel.rent")}
              </span>
              <span className="py-1.5 text-right text-ink">{amount}</span>
              <span className="py-1.5 text-right text-ink-3">{none}</span>

              <span className="py-1.5 pl-4 text-ink">
                <span className="mr-2 text-ink-3">4010</span>
                {t("auth.panel.suppliers")}
              </span>
              <span className="py-1.5 text-right text-ink-3">{none}</span>
              <span className="py-1.5 text-right text-ink">{amount}</span>

              <span className="col-span-3 mt-1.5 border-t border-rule" />
              <span className="pt-2.5" />
              <span className="pt-2.5 text-right font-semibold text-ink">{amount}</span>
              <span className="pt-2.5 text-right font-semibold text-ink">{amount}</span>
            </div>
            <div className="flex items-center gap-2 border-t border-rule px-4 py-2.5 text-xs font-medium text-ok">
              <Icon name="approve" />
              {t("auth.panel.balanced")}
            </div>
          </figure>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 flex-none items-center justify-between gap-2 px-2 sm:px-4">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-(--r) px-2.5 text-sm text-ink-2 hover:bg-hover hover:text-ink"
          >
            <svg className="shell-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
            {t("auth.back")}
          </Link>
          <AuthTools />
        </header>

        <main className="flex flex-1 justify-center px-4 pt-4 pb-16 sm:items-center sm:pt-0">
          <div className="w-full max-w-[400px]">
            <Link href="/" className="mb-6 inline-flex min-h-11 items-center gap-2.5 rounded-(--r) text-[17px] font-semibold text-ink lg:hidden">
              <LogoMark />
              {t("app.name")}
            </Link>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
