"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { translate, type Lang, type MessageKey, type MessageVars } from "./messages";
import { LANG_COOKIE, writeCookie } from "./preferences";

type I18n = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: MessageVars) => string;
};

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ initialLang, children }: { initialLang: Lang; children: ReactNode }) {
  const router = useRouter();
  const [lang, setLangState] = useState(initialLang);

  const value = useMemo<I18n>(
    () => ({
      lang,
      t: (key, vars) => translate(lang, key, vars),
      setLang: (next) => {
        setLangState(next);
        document.documentElement.lang = next;
        writeCookie(LANG_COOKIE, next);
        // Re-renders the server parts, such as the page title, in the new language.
        router.refresh();
      },
    }),
    [lang, router],
  );

  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const i18n = useContext(I18nContext);
  if (!i18n) throw new Error("useI18n() must be used inside <I18nProvider>");
  return i18n;
}

export function useT() {
  return useI18n().t;
}
