"use client";

import { useT } from "./i18n";
import type { MessageKey } from "./messages";

// A page of another role (#395): its title, and that it isn't for this one.
export function PlaceholderPage({ titleKey }: { titleKey: MessageKey }) {
  const t = useT();
  return (
    <>
      <h1 className="shell-title">{t(titleKey)}</h1>
      <p className="shell-lede">{t("placeholder.restricted")}</p>
    </>
  );
}
