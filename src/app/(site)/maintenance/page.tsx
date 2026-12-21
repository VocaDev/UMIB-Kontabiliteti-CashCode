import Link from "next/link";
import { readLang } from "@/components/shell/server";
import { SiteFooter, SiteHeader } from "../chrome";
import { siteT } from "../messages";
import { siteMetadata } from "../site-metadata";

export function generateMetadata() {
  return siteMetadata("site.maintenance.meta.title", "site.maintenance.meta.description");
}

export default async function MaintenancePage() {
  const t = siteT(await readLang());

  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1} className="site-legal-main">
        <h1>{t("site.maintenance.title")}</h1>
        <p className="site-legal-intro">{t("site.maintenance.body")}</p>
        <p><Link className="site-button site-legal-button" href="/">{t("site.maintenance.home")}</Link></p>
      </main>
      <SiteFooter t={t} />
    </>
  );
}
