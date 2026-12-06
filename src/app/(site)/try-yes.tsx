"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/shell/icons";
import { useI18n } from "@/components/shell/i18n";
import { euros, invoice, type EntryCategory } from "./data";
import { JournalInvoice } from "./journal-invoice";
import { siteT } from "./messages";
import { REDUCED_MOTION } from "./motion";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

type View = "ask" | "edit" | "posted";

// The visitor says "Po", or "Ndrysho" and says what it was. All three views share one grid cell,
// so the card keeps one size.
export function TryYes() {
  const t = siteT(useI18n().lang);
  const enhanced = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [view, setView] = useState<View>("ask");
  const [category, setCategory] = useState<EntryCategory>("electricity");
  const [interacted, setInteracted] = useState(false);
  const [pressing, setPressing] = useState(false);
  const yesButton = useRef<HTMLButtonElement>(null);
  const firstOption = useRef<HTMLButtonElement>(null);
  const againButton = useRef<HTMLButtonElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const timer = useRef<number>(null);
  const posted = view === "posted";

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  useLayoutEffect(() => {
    if (!interacted) return;
    const target = view === "posted" ? againButton : view === "edit" ? firstOption : yesButton;
    target.current?.focus({ preventScroll: true });
  }, [interacted, view]);

  function show(next: View) {
    setInteracted(true);
    setView(next);
  }

  function post() {
    if (timer.current !== null) return;
    const confirm = () => {
      timer.current = null;
      setPressing(false);
      setCategory("electricity");
      show("posted");
    };

    if (matchMedia(REDUCED_MOTION).matches) confirm();
    else {
      setPressing(true);
      timer.current = window.setTimeout(confirm, 120);
    }
  }

  function choose(next: EntryCategory) {
    setCategory(next);
    show("posted");
  }

  function reset() {
    if (disclosure.current) disclosure.current.open = true;
    setCategory("electricity");
    show("ask");
  }

  const hidden = (current: boolean) => ({ inert: enhanced && !current, "aria-hidden": enhanced && !current || undefined });

  return (
    <>
      <div className="site-try-card" data-posted={posted} data-interacted={interacted}>
        <p className="site-try-label">{t("site.try.label")}</p>
        <p className="site-try-announcement" aria-live="polite" aria-atomic="true">
          {posted ? t("site.try.done") : ""}
        </p>
        <div className="site-try-panels">
          <div className="site-try-panel site-try-draft" data-current={view === "ask"} {...hidden(view === "ask")}>
            <p className="site-try-question">{t("site.try.question")}</p>
            <p className="site-try-meta">
              <time dateTime={invoice.isoDate}>{invoice.date}</time> · {t("site.views.vat")} {euros(invoice.vat)}
            </p>
            <div className="site-try-why">
              <p className="site-try-reason-space" aria-hidden="true">{t("site.try.reason")}</p>
              <details ref={disclosure} open>
                <summary><Icon name="chevronDown" />{t("site.try.why")}</summary>
                <p>{t("site.try.reason")}</p>
              </details>
            </div>
            <div className="site-try-actions">
              <button type="button" className="site-try-yes" ref={yesButton}
                data-pressing={pressing} onClick={post}>{t("site.try.yes")}</button>
              <button type="button" className="site-try-change" onClick={() => show("edit")}>
                {t("site.try.change")}
              </button>
            </div>
          </div>
          <div className="site-try-panel site-try-edit" data-current={view === "edit"} {...hidden(view === "edit")}>
            <p className="site-try-question">{t("site.try.changeQuestion")}</p>
            <div className="site-try-options">
              <button type="button" className="site-try-option" ref={firstOption} onClick={() => choose("electricity")}>
                {t("site.try.optionElectricity")}
              </button>
              <button type="button" className="site-try-option" onClick={() => choose("other")}>
                {t("site.try.optionOther")}
              </button>
            </div>
            <button type="button" className="site-try-again" onClick={() => show("ask")}>{t("site.try.back")}</button>
          </div>
          <div className="site-try-panel site-try-posted" data-current={posted} {...hidden(posted)}>
            <p className="site-try-done"><Icon name="check" />{t("site.try.done")}</p>
            <JournalInvoice t={t} category={category} />
            <p className="site-try-after">{t("site.try.after")}</p>
            <button type="button" className="site-try-again" ref={againButton} onClick={reset}>
              {t("site.try.again")}
            </button>
          </div>
        </div>
      </div>
      <p className="site-try-caption">
        {t("site.try.caption")}{" "}<a href="#si-funksionon">{t("site.try.captionLink")}</a>
      </p>
    </>
  );
}
