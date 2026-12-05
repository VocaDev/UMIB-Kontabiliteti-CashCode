import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { translate, type MessageKey } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { LegalHeader } from "../legal-header";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  return {
    title: translate(lang, "site.legal.privacy.title"),
    description: translate(lang, "site.legal.privacy.description"),
  };
}

export default async function PrivacyPage() {
  const lang = await readLang();
  const t = (key: MessageKey) => translate(lang, key);

  return (
    <div className="site-legal-page">
      <LegalHeader />
      <main className="site-legal-main">
        <p className="site-legal-draft">{t("site.legal.draft")}</p>
        <h1>{t("site.legal.privacy.title")}</h1>
        <p className="site-legal-intro">{t("site.legal.privacy.intro")}</p>

        <section className="site-legal-section" aria-labelledby="privacy-data">
          <h2 id="privacy-data">{t("site.legal.privacy.dataTitle")}</h2>
          <ul className="site-legal-list">
            <li>{t("site.legal.privacy.dataAccount")}</li>
            <li>{t("site.legal.privacy.dataBooks")}</li>
            <li>{t("site.legal.privacy.dataDocuments")}</li>
            <li>{t("site.legal.privacy.dataAudit")}</li>
          </ul>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-services">
          <h2 id="privacy-services">{t("site.legal.privacy.servicesTitle")}</h2>
          <p>{t("site.legal.privacy.operator")}</p>
          <ul className="site-legal-list">
            <li>{t("site.legal.privacy.database")}</li>
            <li>{t("site.legal.privacy.hosting")}</li>
            <li>{t("site.legal.privacy.ai")}</li>
          </ul>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-retention">
          <h2 id="privacy-retention">{t("site.legal.privacy.retentionTitle")}</h2>
          <p>{t("site.legal.privacy.retention")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-rights">
          <h2 id="privacy-rights">{t("site.legal.privacy.rightsTitle")}</h2>
          <p>{t("site.legal.privacy.rights")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-requests">
          <h2 id="privacy-requests">{t("site.legal.privacy.requestsTitle")}</h2>
          <p>{t("site.legal.privacy.requests")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-contact">
          <h2 id="privacy-contact">{t("site.legal.contactTitle")}</h2>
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
