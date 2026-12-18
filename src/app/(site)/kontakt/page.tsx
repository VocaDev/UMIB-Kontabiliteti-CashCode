import { readLang } from "@/components/shell/server";
import { SiteFooter, SiteHeader } from "../chrome";
import { SUPPORT_EMAIL } from "../contact";
import { siteT } from "../messages";
import { siteMetadata } from "../site-metadata";

export function generateMetadata() {
  return siteMetadata("site.contact.meta.title", "site.contact.meta.description");
}

export default async function ContactPage() {
  const t = siteT(await readLang());
  const emailHref = `mailto:${SUPPORT_EMAIL}`;
  const demoHref = `${emailHref}?subject=${encodeURIComponent(t("site.contact.email.subject"))}`
    + `&body=${encodeURIComponent(t("site.contact.email.body"))}`;

  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1} className="site-legal-main">
        <h1>{t("site.contact.title")}</h1>
        <p className="site-legal-intro">{t("site.contact.lead")}</p>
        <p>{t("site.contact.email")}: <a href={emailHref}>{SUPPORT_EMAIL}</a></p>
        <p><a className="site-pricing-access" href={demoHref}>{t("site.contact.demo")}</a></p>
      </main>
      <SiteFooter t={t} />
    </>
  );
}
