"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/shell/icons";
import { useI18n } from "@/components/shell/i18n";
import { euros, invoice } from "./data";
import { JournalInvoice } from "./journal-invoice";
import { siteT } from "./messages";
import { REDUCED_MOTION } from "./motion";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function TryYes() {
  const t = siteT(useI18n().lang);
  const enhanced = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [posted, setPosted] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [pressing, setPressing] = useState(false);
  const yesButton = useRef<HTMLButtonElement>(null);
  const againButton = useRef<HTMLButtonElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const timer = useRef<number>(null);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  useLayoutEffect(() => {
    if (interacted) (posted ? againButton : yesButton).current?.focus({ preventScroll: true });
  }, [interacted, posted]);

  function post() {
    if (timer.current !== null) return;
    const confirm = () => {
      timer.current = null;
      setPressing(false);
      setInteracted(true);
      setPosted(true);
    };

    if (matchMedia(REDUCED_MOTION).matches) confirm();
    else {
      setPressing(true);
      timer.current = window.setTimeout(confirm, 120);
    }
  }

  function reset() {
    if (disclosure.current) disclosure.current.open = true;
    setPosted(false);
  }

  return (
    <>
      <div className="site-try-card" data-posted={posted} data-interacted={interacted}>
        <p className="site-try-label">{t("site.try.label")}</p>
        <p className="site-try-announcement" aria-live="polite" aria-atomic="true">
          {posted ? t("site.try.done") : ""}
        </p>
        <div className="site-try-panels">
          <div className="site-try-panel site-try-draft" data-current={!posted}
            inert={enhanced && posted} aria-hidden={enhanced && posted || undefined}>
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
            <button type="button" className="site-try-yes" ref={yesButton}
              data-pressing={pressing} onClick={post}>{t("site.try.yes")}</button>
          </div>
          <div className="site-try-panel site-try-posted" data-current={posted}
            inert={enhanced && !posted} aria-hidden={enhanced && !posted || undefined}>
            <p className="site-try-done"><Icon name="check" />{t("site.try.done")}</p>
            <JournalInvoice t={t} />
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
