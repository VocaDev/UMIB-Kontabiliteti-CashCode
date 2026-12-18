"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/components/shell/i18n";
import { LANGS } from "@/components/shell/messages";
import { siteT } from "./messages";

/** The language switch. The website has one light look, so there is no theme switch here. */
export function SiteControls() {
  const { lang, setLang } = useI18n();
  const t = siteT(lang);

  return (
    <div className="site-languages" role="group" aria-label={t("site.language.label")}>
      {LANGS.map((language) => (
        <button key={language} type="button" aria-pressed={lang === language}
          onClick={() => { if (lang !== language) setLang(language); }}>
          {t(`site.language.${language}`)}
        </button>
      ))}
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
