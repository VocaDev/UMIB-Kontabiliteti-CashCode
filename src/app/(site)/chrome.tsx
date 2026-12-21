import Link from "next/link";
import { HELP_PATH, SIGN_IN_PATH, SIGN_UP_PATH } from "@/modules/tenancy/home";
import { SiteBrand } from "./brand";
import { HeaderScrollState, SiteControls } from "./controls";
import { SiteMenu } from "./menu";
import type { SiteT } from "./messages";

const sections = [
  ["/#si-funksionon", "site.nav.story"],
  ["/#siguria", "site.nav.security"],
  ["/#pyetje", "site.nav.faq"],
] as const;
const products = [
  ["/per-kontabiliste", "site.nav.accountants"],
  ["/per-biznese", "site.nav.owners"],
  ["/cmimet", "site.nav.pricing"],
] as const;

const help = [HELP_PATH, "site.nav.help"] as const;

function NavigationLinks({ t }: { t: SiteT }) {
  return [sections[0], ...products, help].map(([href, key]) => <Link key={href} href={href}>{t(key)}</Link>);
}

/** `signUp` is the sign-up link; a page for one audience passes the one with its account type. */
export function SiteHeader({ t, signUp = SIGN_UP_PATH }: { t: SiteT; signUp?: string }) {
  return (
    <>
      <a className="site-skip" href="#site-main">{t("site.skip")}</a>
      <header className="site-header">
        <HeaderScrollState />
        <div className="site-wrap site-header-inner">
          <SiteBrand label={t("site.brand")} place="header" />
          <nav className="site-header-nav" aria-label={t("site.nav.label")}><NavigationLinks t={t} /></nav>
          <div className="site-header-actions">
            <SiteControls />
            <Link className="site-sign-in" href={SIGN_IN_PATH}>{t("site.nav.signIn")}</Link>
            <Link className="site-button site-button-small" href={signUp}>{t("site.nav.signUp")}</Link>
            <SiteMenu label={t("site.nav.menu")}>
              <nav aria-label={t("site.nav.menu")}>
                <NavigationLinks t={t} />
                <Link href={SIGN_IN_PATH}>{t("site.nav.signIn")}</Link>
              </nav>
              <SiteControls />
            </SiteMenu>
          </div>
        </div>
      </header>
    </>
  );
}

const credits = [
  ["site.credits.freelancer", "Samsung Memory", "https://unsplash.com/photos/ouf1Fp143XU"],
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
            {sections.map(([href, key]) => <Link key={href} href={href}>{t(key)}</Link>)}
          </nav>
          <nav className="site-footer-links" aria-labelledby="site-footer-product">
            <p id="site-footer-product">{t("site.footer.product")}</p>
            {[...products, help].map(([href, key]) => <Link key={href} href={href}>{t(key)}</Link>)}
          </nav>
          <nav className="site-footer-links" aria-labelledby="site-footer-legal">
            <p id="site-footer-legal">{t("site.legal.footerNavigation")}</p>
            <Link href="/privatesia">{t("site.legal.privacy")}</Link>
            <Link href="/kushtet">{t("site.legal.terms")}</Link>
          </nav>
          <nav className="site-footer-links" aria-labelledby="site-footer-account">
            <p id="site-footer-account">{t("site.footer.account")}</p>
            <Link href={SIGN_IN_PATH}>{t("site.nav.signIn")}</Link>
            <Link href={SIGN_UP_PATH}>{t("site.nav.signUp")}</Link>
          </nav>
        </div>
        <p className="site-credits">
          {t("site.credits.label")}{" "}
          {credits.map(([key, author, href], index) => (
            <span key={key}>{index > 0 && ", "}<a href={href}>{t(key)}</a> ({author})</span>
          ))}. {t("site.credits.people")}
        </p>
      </div>
    </footer>
  );
}
