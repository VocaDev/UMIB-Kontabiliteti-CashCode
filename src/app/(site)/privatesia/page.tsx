import type { Metadata } from "next";
import { readLang } from "@/components/shell/server";
import { SiteFooter, SiteHeader } from "../chrome";
import { SUPPORT_EMAIL } from "../contact";
import { siteT } from "../messages";

export async function generateMetadata(): Promise<Metadata> {
  const t = siteT(await readLang());
  const title = t("site.legal.privacy.title");
  const description = t("site.legal.privacy.description");
  return { title, description, openGraph: { title, description, type: "website" } };
}

export default async function PrivacyPage() {
  const t = siteT(await readLang());
  const support = (text: string) => text.replaceAll("[email]", SUPPORT_EMAIL);

  return (
    <>
      <SiteHeader t={t} />
      <main className="site-legal-main" id="site-main" tabIndex={-1}>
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
          <p>{support(t("site.legal.privacy.requests"))}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-cookies">
          <h2 id="privacy-cookies">{t("site.legal.privacy.cookiesTitle")}</h2>
          <p>{t("site.legal.privacy.cookies")}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="privacy-contact">
          <h2 id="privacy-contact">{t("site.legal.contactTitle")}</h2>
          <p>{support(t("site.legal.contact"))}</p>
        </section>
      </main>
      <SiteFooter t={t} />
    </>
  );
}
