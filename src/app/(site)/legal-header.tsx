"use client";

import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/shell/icons";
import { useI18n, useT } from "@/components/shell/i18n";
import { setTheme } from "@/components/shell/preferences";

export function LegalHeader() {
  const t = useT();
  const { lang, setLang } = useI18n();

  return (
    <header className="site-header">
      <Link href="/" className="site-brand" aria-label={t("site.legal.home")}>
        <Image src="/logo-mark.svg" alt="" width={28} height={28} unoptimized />
        <span>Kontix</span>
      </Link>
      <nav className="site-tools" aria-label={t("site.preferences")}>
        <button
          type="button"
          className="site-tool site-language"
          onClick={() => setLang(lang === "sq" ? "en" : "sq")}
        >
          {t("site.switchLanguage")}
        </button>
        <button
          type="button"
          className="site-tool site-theme"
          onClick={() => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark")}
          aria-label={t("site.toggleTheme")}
        >
          <span className="site-theme-sun"><Icon name="sun" /></span>
          <span className="site-theme-moon"><Icon name="moon" /></span>
        </button>
        <Link href="/kycu" className="site-sign-in">{t("site.signIn")}</Link>
      </nav>
    </header>
  );
}
