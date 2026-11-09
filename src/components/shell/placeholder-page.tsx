"use client";

import { useT } from "./i18n";
import type { MessageKey } from "./messages";

// Stands in for every page until it is built: the translated page title inside the shell.
export function PlaceholderPage({ titleKey }: { titleKey: MessageKey }) {
  const t = useT();
  return (
    <>
      <h1 className="shell-title">{t(titleKey)}</h1>
      <p className="shell-lede">{t("placeholder.lede")}</p>
    </>
  );
}
