"use client";

import { useT } from "./i18n";
import type { MessageKey } from "./messages";

// Stands in for every page until it is built: the translated page title inside the shell.
export function PlaceholderPage({ titleKey, restricted = true }: { titleKey: MessageKey; restricted?: boolean }) {
  const t = useT();
  return (
    <>
      <h1 className="shell-title">{t(titleKey)}</h1>
      <p className="shell-lede">{t(restricted ? "placeholder.restricted" : "placeholder.lede")}</p>
    </>
  );
}
