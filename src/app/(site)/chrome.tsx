import Link from "next/link";
import { SIGN_IN_PATH, SIGN_UP_PATH } from "@/modules/tenancy/home";
import { SiteBrand } from "./brand";
import { HeaderScrollState, SiteControls } from "./controls";
import type { SiteT } from "./messages";

const navigation = [
  ["/per-kontabiliste", "site.nav.accountants"],
  ["/per-biznese", "site.nav.businesses"],
  ["/cmimet", "site.nav.pricing"],
] as const;

export function SiteHeader({ t }: { t: SiteT }) {
  return (
    <>
      <a className="site-skip" href="#site-main">{t("site.skip")}</a>
      <header className="site-header site-navy">
        <HeaderScrollState />
        <div className="site-wrap site-header-inner">
          <SiteBrand label={t("site.brand")} place="header" />
          <nav className="site-header-nav" aria-label={t("site.nav.label")}>
            {navigation.map(([href, key]) => <Link key={href} href={href}>{t(key)}</Link>)}
          </nav>
          <div className="site-header-actions">
            <SiteControls header />
            <Link className="site-sign-in" href={SIGN_IN_PATH}>{t("site.nav.signIn")}</Link>
          </div>
        </div>
      </header>
    </>
  );
}

const credits = [
  {
    photo: "site.credits.hands", license: "site.credits.hands.license",
    source: "https://commons.wikimedia.org/wiki/File:Baker_woman%27s_hands_kneading_bread_dough.jpg",
    terms: "https://creativecommons.org/licenses/by/2.0/",
  },
  {
    photo: "site.credits.city", license: "site.credits.city.license",
    source: "https://commons.wikimedia.org/wiki/File:Mitrovica_by_Kushtrim_Hoti.jpg",
    terms: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
] as const;

export function SiteFooter({ t }: { t: SiteT }) {
  return (
    <footer className="site-footer">
      <div className="site-wrap">
        <div className="site-footer-main">
          <div className="site-footer-brand">
            <SiteBrand label={t("site.brand")} place="footer" />
            <p>{t("site.footer.by")}</p>
            <SiteControls />
          </div>
          <nav className="site-footer-links" aria-labelledby="site-footer-page">
            <p id="site-footer-page">{t("site.footer.page")}</p>
            <Link href="/#si-funksionon">{t("site.nav.story")}</Link>
            <Link href="/#siguria">{t("site.nav.security")}</Link>
            <Link href="/#pyetje">{t("site.nav.faq")}</Link>
          </nav>
          <nav className="site-footer-links" aria-labelledby="site-footer-product">
            <p id="site-footer-product">{t("site.footer.product")}</p>
            {navigation.map(([href, key]) => <Link key={href} href={href}>{t(key)}</Link>)}
          </nav>
          <nav className="site-footer-links" aria-labelledby="site-footer-legal">
            <p id="site-footer-legal">{t("site.legal.footerNavigation")}</p>
            <Link href="/privatesia">{t("site.legal.privacy")}</Link>
            <Link href="/kushtet">{t("site.legal.terms")}</Link>
            <Link href="/#pyetje">{t("site.footer.help")}</Link>
            <Link href="/kontakt">{t("site.contact.title")}</Link>
          </nav>
          <nav className="site-footer-links" aria-labelledby="site-footer-account">
            <p id="site-footer-account">{t("site.footer.account")}</p>
            <Link href={SIGN_IN_PATH}>{t("site.nav.signIn")}</Link>
            <Link href={SIGN_UP_PATH}>{t("site.nav.signUp")}</Link>
          </nav>
        </div>
        <div className="site-credits">
          <p>{t("site.credits.label")}</p>
          <ul role="list">
            {credits.map(({ photo, license, source, terms }) => {
              const name = t(license);
              const [before, after] = t(photo).split(name);
              return (
                <li key={source}><a href={source}>{before.trimEnd().replace(/,$/, "")}</a>,{" "}
                  <a href={terms}>{name}</a>{after}</li>
              );
            })}
          </ul>
        </div>
      </div>
    </footer>
  );
}
