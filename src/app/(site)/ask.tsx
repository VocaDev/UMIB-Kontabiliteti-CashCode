"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/shell/icons";
import { useI18n } from "@/components/shell/i18n";
import { euros, invoice } from "./data";
import { siteT } from "./messages";

type Answer = "yes" | "no";

// The question of the app, for the visitor to answer. "Po" shows the entry with equal debit and credit.
export function AskCard() {
  const t = siteT(useI18n().lang);
  const yes = useRef<HTMLButtonElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const [answer, setAnswer] = useState<Answer>();

  function reply(next?: Answer) {
    setAnswer(next);
    // The pressed button goes away, so the focus moves to the one that replaces it.
    requestAnimationFrame(() => (next ? again : yes).current?.focus({ preventScroll: true }));
  }

  return (
    <div className="site-ask">
      <p className="site-sr" aria-live="polite">{answer ? t(answer === "yes" ? "site.demo.posted" : "site.demo.refused") : ""}</p>
      <div className="site-ask-view" data-on={!answer}>
        <p className="site-ask-bill"><span>{invoice.supplier}</span><b>{euros(invoice.total)}</b></p>
        <p className="site-ask-question">{t("site.demo.question")}</p>
        <div className="site-ask-actions">
          <button ref={yes} type="button" className="site-button" onClick={() => reply("yes")}>{t("site.demo.yes")}</button>
          <button type="button" className="site-button site-button-quiet" onClick={() => reply("no")}>{t("site.demo.no")}</button>
        </div>
        <details className="site-more">
          <summary>{t("site.demo.why")}</summary>
          <p>{t("site.demo.reason")}</p>
        </details>
      </div>
      <div className="site-ask-view" data-on={!!answer}>
        {answer === "no"
          ? <p className="site-ask-question">{t("site.demo.refused")}</p>
          : <>
            <p className="site-ok"><Icon name="check" />{t("site.demo.posted")}</p>
            <table className="site-entry">
              <thead>
                <tr>
                  <th scope="col">{t("site.field.account")}</th>
                  <th scope="col">{t("site.entry.debit")}</th>
                  <th scope="col">{t("site.entry.credit")}</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.code}>
                    <th scope="row">{t(line.name)}</th>
                    <td>{line.debit && euros(line.debit)}</td>
                    <td>{line.credit && euros(line.credit)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t("site.total")}</th>
                  <td><span className="site-double">{euros(invoice.total)}</span></td>
                  <td><span className="site-double">{euros(invoice.total)}</span></td>
                </tr>
              </tfoot>
            </table>
          </>}
        <button ref={again} type="button" className="site-link-button" onClick={() => reply()}>{t("site.demo.again")}</button>
      </div>
    </div>
  );
}
