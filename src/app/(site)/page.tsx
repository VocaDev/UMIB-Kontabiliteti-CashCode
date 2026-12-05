"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import { useI18n, useT } from "@/components/shell/i18n";
import { Icon } from "@/components/shell/icons";
import { setTheme } from "@/components/shell/preferences";

export default function SiteHome() {
  const t = useT();
  const { lang, setLang } = useI18n();
  const [preview, setPreview] = useState<"question" | "approved" | "edit">("question");
  const [showReason, setShowReason] = useState(false);

  return (
    <div className="site-home">
      <header className="site-header">
        <Link href="/" className="site-brand" aria-label="Kontix">
          <Image src="/logo-mark.svg" alt="" width="28" height="28" unoptimized />
          <span>Kontix</span>
        </Link>

        <nav className="site-tools" aria-label={t("site.preferences")}>
          <button
            type="button"
            className="site-tool site-language"
            onClick={() => setLang(lang === "sq" ? "en" : "sq")}
          >
            {t("site.switchLanguage")}
          </button>
          <button
            type="button"
            className="site-tool site-theme"
            onClick={() => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark")}
            aria-label={t("site.toggleTheme")}
          >
            <span className="site-theme-sun"><Icon name="sun" /></span>
            <span className="site-theme-moon"><Icon name="moon" /></span>
          </button>
          <Link href="/kycu" className="site-sign-in">
            {t("site.signIn")}
          </Link>
        </nav>
      </header>

      <main className="site-main">
        <section className="site-hero" aria-labelledby="site-headline">
          <div className="site-copy">
            <div className="site-eyebrow">
              <span aria-hidden="true" />
              {t("site.eyebrow")}
            </div>
            <h1 id="site-headline">{t("site.headline")}</h1>
            <p className="site-lede">{t("site.lede")}</p>

            <div className="site-actions" aria-label={t("site.chooseMode")}>
              <Link href="/regjistrohu?mode=business" className="site-action site-action-owner">
                {t("site.owner")}
              </Link>
              <Link href="/regjistrohu?mode=accountant" className="site-action site-action-accountant">
                {t("site.accountant")}
              </Link>
            </div>

            <p className="site-no-card">{t("site.noCard")}</p>
          </div>

          <div className="site-preview" aria-label={t("site.previewAttention")}>
            <div className="site-preview-head">
              <span className="site-preview-dot" aria-hidden="true" />
              <strong>{t("site.previewAttention")}</strong>
              <span className="site-preview-status">{t("site.previewStatus")}</span>
            </div>

            {preview === "question" && (
              <div className="site-question">
                <p>{t("site.previewInvoice")}</p>
                <div className="site-answer">
                  <button type="button" className="site-answer-yes" onClick={() => setPreview("approved")}>
                    {t("site.previewApprove")}
                  </button>
                  <button type="button" className="site-answer-edit" onClick={() => setPreview("edit")}>
                    {t("site.previewEdit")}
                  </button>
                </div>
              </div>
            )}

            {preview === "approved" && (
              <div className="site-preview-result" role="status" aria-live="polite">
                <span className="site-preview-result-check" aria-hidden="true">✓</span>
                <div>
                  <strong>{t("site.previewApproved")}</strong>
                  <p>{t("site.previewApprovedDetail")}</p>
                </div>
                <button type="button" onClick={() => { setPreview("question"); setShowReason(false); }}>{t("site.previewUndo")}</button>
              </div>
            )}

            {preview === "edit" && (
              <div className="site-preview-edit" role="group" aria-label={t("site.previewEdit")}>
                <p>{t("site.previewEditQuestion")}</p>
                <div className="site-edit-options">
                  {[t("site.previewEditRent"), t("site.previewEditOther")].map((option) => (
                    <button type="button" key={option} onClick={() => setPreview("approved")}>{option}</button>
                  ))}
                </div>
              </div>
            )}

            <div className="site-week">
              <h2>{t("site.previewWeek")}</h2>
              <div className="site-week-row">
                <span className="site-week-check" aria-hidden="true">✓</span>
                <span>{t("site.previewLineOne")}</span>
                <button type="button" className="site-why" onClick={() => setShowReason((value) => !value)} aria-expanded={showReason}>
                  {t("site.previewWhy")}
                </button>
              </div>
              {showReason && <p className="site-reason" role="status">{t("site.previewReason")}</p>}
              <div className="site-week-row">
                <span className="site-week-check" aria-hidden="true">✓</span>
                <span>{t("site.previewLineTwo")}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="site-modes" aria-labelledby="site-modes-title">
          <div className="site-section-heading">
            <p>{t("site.modesKicker")}</p>
            <h2 id="site-modes-title">{t("site.modesTitle")}</h2>
          </div>
          <div className="site-mode-grid">
            <article className="site-mode-card site-mode-owner">
              <span className="site-mode-number">01</span>
              <h3>{t("site.ownerCardTitle")}</h3>
              <p>{t("site.ownerCardText")}</p>
              <ul>
                <li>{t("site.ownerCardOne")}</li>
                <li>{t("site.ownerCardTwo")}</li>
                <li>{t("site.ownerCardThree")}</li>
              </ul>
              <Link href="/regjistrohu?mode=business" className="site-card-link">{t("site.ownerCardAction")} <span aria-hidden="true">→</span></Link>
            </article>
            <article className="site-mode-card">
              <span className="site-mode-number">02</span>
              <h3>{t("site.accountantCardTitle")}</h3>
              <p>{t("site.accountantCardText")}</p>
              <ul>
                <li>{t("site.accountantCardOne")}</li>
                <li>{t("site.accountantCardTwo")}</li>
                <li>{t("site.accountantCardThree")}</li>
              </ul>
              <Link href="/regjistrohu?mode=accountant" className="site-card-link">{t("site.accountantCardAction")} <span aria-hidden="true">→</span></Link>
            </article>
          </div>
        </section>

        <section className="site-flow" aria-labelledby="site-flow-title">
          <div className="site-section-heading">
            <p>{t("site.flowKicker")}</p>
            <h2 id="site-flow-title">{t("site.flowTitle")}</h2>
          </div>
          <ol className="site-flow-list">
            <li><span>1</span><div><strong>{t("site.flowOneTitle")}</strong><p>{t("site.flowOneText")}</p></div></li>
            <li><span>2</span><div><strong>{t("site.flowTwoTitle")}</strong><p>{t("site.flowTwoText")}</p></div></li>
            <li><span>3</span><div><strong>{t("site.flowThreeTitle")}</strong><p>{t("site.flowThreeText")}</p></div></li>
          </ol>
        </section>

        <section className="site-trust" aria-labelledby="site-trust-title">
          <h2 id="site-trust-title">{t("site.trustTitle")}</h2>
          <div className="site-trust-grid">
            <p><span aria-hidden="true">✓</span>{t("site.trustOne")}</p>
            <p><span aria-hidden="true">✓</span>{t("site.trustTwo")}</p>
            <p><span aria-hidden="true">✓</span>{t("site.trustThree")}</p>
          </div>
        </section>

        <section className="site-faq" aria-labelledby="site-faq-title">
          <h2 id="site-faq-title">{t("site.faqTitle")}</h2>
          <div className="site-faq-grid">
            <details><summary>{t("site.faqOneQuestion")}</summary><p>{t("site.faqOneAnswer")}</p></details>
            <details><summary>{t("site.faqTwoQuestion")}</summary><p>{t("site.faqTwoAnswer")}</p></details>
            <details><summary>{t("site.faqThreeQuestion")}</summary><p>{t("site.faqThreeAnswer")}</p></details>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <Link href="/" className="site-brand" aria-label="Kontix"><Image src="/logo-mark.svg" alt="" width="24" height="24" unoptimized /><span>Kontix</span></Link>
        <p>{t("site.footer")}</p>
        <nav className="site-footer-links" aria-label={t("site.legal.footerNavigation")}>
          <Link href="/privatesia">{t("site.legal.privacy")}</Link>
          <Link href="/kushtet">{t("site.legal.terms")}</Link>
        </nav>
      </footer>
    </div>
  );
}
