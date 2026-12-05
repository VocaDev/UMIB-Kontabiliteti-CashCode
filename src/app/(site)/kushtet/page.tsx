import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { translate, type MessageKey } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { LegalHeader } from "../legal-header";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return {
    title: translate(lang, "site.legal.terms.title"),
    description: translate(lang, "site.legal.terms.description"),
  };
}

export default async function TermsPage() {
  const lang = await readLang();
  const t = (key: MessageKey) => translate(lang, key);

  return (
    <div className="site-legal-page">
      <LegalHeader />
      <main className="site-legal-main">
        <p className="site-legal-draft">{t("site.legal.draft")}</p>
        <h1>{t("site.legal.terms.title")}</h1>
        <p className="site-legal-intro">{t("site.legal.terms.intro")}</p>

        <section className="site-legal-section" aria-labelledby="terms-work">
          <h2 id="terms-work">{t("site.legal.terms.workTitle")}</h2>
          <p>{t("site.legal.terms.work")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-filing">
          <h2 id="terms-filing">{t("site.legal.terms.filingTitle")}</h2>
          <p>{t("site.legal.terms.filing")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-beta">
          <h2 id="terms-beta">{t("site.legal.terms.betaTitle")}</h2>
          <p>{t("site.legal.terms.beta")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-data">
          <h2 id="terms-data">{t("site.legal.terms.dataTitle")}</h2>
          <p>{t("site.legal.terms.data")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-closing">
          <h2 id="terms-closing">{t("site.legal.terms.closingTitle")}</h2>
          <p>{t("site.legal.terms.closing")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-contact">
          <h2 id="terms-contact">{t("site.legal.contactTitle")}</h2>
          <p>{t("site.legal.contact")}</p>
        </section>
      </main>
      <footer className="site-footer">
        <Link href="/" className="site-brand" aria-label={t("site.legal.home")}>
          <Image src="/logo-mark.svg" alt="" width={24} height={24} unoptimized />
          <span>Kontix</span>
        </Link>
        <p>{t("site.footer")}</p>
        <nav className="site-footer-links" aria-label={t("site.legal.footerNavigation")}>
          <Link href="/privatesia">{t("site.legal.privacy")}</Link>
          <Link href="/kushtet">{t("site.legal.terms")}</Link>
        </nav>
      </footer>
    </div>
  );
}
