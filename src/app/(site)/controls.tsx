"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/shell/icons";
import { useI18n } from "@/components/shell/i18n";
import { LANGS } from "@/components/shell/messages";
import { useTheme } from "@/components/shell/hooks";
import { setTheme } from "@/components/shell/preferences";
import { siteT } from "./messages";

export function SiteControls({ header = false }: { header?: boolean }) {
  const { lang, setLang } = useI18n();
  const t = siteT(lang);
  const theme = useTheme();
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <div className="site-controls">
      <div className="site-languages" role="group" aria-label={t("site.language.label")}>
        {LANGS.map((language) => (
          <button key={language} type="button" aria-pressed={lang === language}
            onClick={() => { if (lang !== language) setLang(language); }}>
            {t(`site.language.${language}`)}
          </button>
        ))}
      </div>
      <button className={`site-icon-button${header ? " site-header-theme" : ""}`} type="button"
        onClick={() => setTheme(nextTheme)} aria-label={t(`site.theme.${nextTheme}`)}>
        <Icon name={theme === "dark" ? "sun" : "moon"} />
      </button>
    </div>
  );
}

export function HeaderScrollState() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const header = marker.current?.parentElement;
    if (!header) return;

    function update() {
      header?.toggleAttribute("data-scrolled", window.scrollY > 8);
    }

    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return <span ref={marker} hidden />;
}
