import Link from "next/link";
import { readLang } from "@/components/shell/server";
import { SiteHeader, SiteFooter } from "./chrome";
import { siteT } from "./messages";

export default async function SiteNotFound() {
  const t = siteT(await readLang());
  return (
    <>
      <SiteHeader t={t} />
      <main className="site-legal-main" id="site-main" tabIndex={-1}>
        <p className="site-product-eyebrow">404</p>
        <h1>{t("site.missing.title")}</h1>
        <p className="site-legal-intro">{t("site.missing.body")}</p>
        <Link className="site-pricing-access" href="/">{t("site.maintenance.home")}</Link>
      </main>
      <SiteFooter t={t} />
    </>
  );
}
