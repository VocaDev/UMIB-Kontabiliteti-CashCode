"use client";

import { useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { useI18n } from "@/components/shell/i18n";
import { siteT } from "./messages";

const tabs = ["owner", "accountant"] as const;
type Tab = (typeof tabs)[number];

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function InvoiceTabs({ owner, accountant }: { owner: ReactNode; accountant: ReactNode }) {
  const t = siteT(useI18n().lang);
  const id = useId();
  const [selected, setSelected] = useState<Tab>("owner");
  const [hasSwitched, setHasSwitched] = useState(false);
  const enhanced = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const ownerTab = useRef<HTMLButtonElement>(null);
  const accountantTab = useRef<HTMLButtonElement>(null);

  function select(tab: Tab) {
    if (tab === selected) return;
    setSelected(tab);
    setHasSwitched(true);
  }

  function handleKeys(event: KeyboardEvent<HTMLButtonElement>) {
    let next: Tab;
    if (event.key === "Home") next = "owner";
    else if (event.key === "End") next = "accountant";
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      next = selected === "owner" ? "accountant" : "owner";
    } else return;
    event.preventDefault();
    select(next);
    (next === "owner" ? ownerTab : accountantTab).current?.focus();
  }

  return (
    <div className="site-invoice-switcher" data-switched={hasSwitched}>
      <div className="site-tablist" role="tablist" aria-label={t("site.views.title")}>
        {tabs.map((tab) => (
          <button type="button" role="tab" key={tab} id={`${id}-tab-${tab}`}
            ref={tab === "owner" ? ownerTab : accountantTab}
            aria-controls={`${id}-panel-${tab}`} aria-selected={selected === tab}
            tabIndex={selected === tab ? 0 : -1}
            onClick={() => select(tab)} onKeyDown={handleKeys}>
            {t(`site.views.${tab}`)}
          </button>
        ))}
      </div>
      <div className="site-invoice-panels">
        {tabs.map((tab) => (
          <div className="site-invoice-panel" key={tab} data-selected={selected === tab}
            id={`${id}-panel-${tab}`} inert={enhanced && selected !== tab}
            role={enhanced ? "tabpanel" : undefined}
            tabIndex={enhanced && selected === tab ? 0 : undefined}
            aria-labelledby={enhanced ? `${id}-tab-${tab}` : undefined}>
            <h3>{t(`site.views.${tab}`)}</h3>
            {tab === "owner" ? owner : accountant}
          </div>
        ))}
      </div>
    </div>
  );
}
