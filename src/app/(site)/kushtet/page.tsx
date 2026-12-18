import type { Metadata } from "next";
import { readLang } from "@/components/shell/server";
import { SiteFooter, SiteHeader } from "../chrome";
import { SUPPORT_EMAIL } from "../contact";
import { siteT } from "../messages";

export async function generateMetadata(): Promise<Metadata> {
  const t = siteT(await readLang());
  const title = t("site.legal.terms.title");
  const description = t("site.legal.terms.description");
  return { title, description, openGraph: { title, description, type: "website" } };
}

export default async function TermsPage() {
  const t = siteT(await readLang());
  const support = (text: string) => text.replaceAll("[email]", SUPPORT_EMAIL);

  return (
    <>
      <SiteHeader t={t} />
      <main className="site-legal-main" id="site-main" tabIndex={-1}>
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
          <p>{support(t("site.legal.terms.data"))}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-closing">
          <h2 id="terms-closing">{t("site.legal.terms.closingTitle")}</h2>
          <p>{support(t("site.legal.terms.closing"))}</p>
        </section>

        <section className="site-legal-section" aria-labelledby="terms-contact">
          <h2 id="terms-contact">{t("site.legal.contactTitle")}</h2>
          <p>{support(t("site.legal.contact"))}</p>
        </section>
      </main>
      <SiteFooter t={t} />
    </>
  );
}
