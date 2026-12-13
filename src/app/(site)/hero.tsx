import Link from "next/link";
import { SIGN_IN_PATH, SIGN_UP_PATH } from "@/modules/tenancy/home";
import type { SiteT } from "./messages";
import { TryYes } from "./try-yes";

export function ModeLinks({ t }: { t: SiteT }) {
  return (
    <div className="site-modes">
      {(["business", "accountant"] as const).map((mode) => (
        <Link key={mode} href={`${SIGN_UP_PATH}?mode=${mode}`} className="site-mode">
          <strong>{t(`site.mode.${mode}.title`)}</strong>
          <span>{t(`site.mode.${mode}.hint`)}</span>
          {mode === "accountant" && <small>{t("site.mode.accountant.tag")}</small>}
          <span className="site-mode-action">{t("site.mode.action")}</span>
        </Link>
      ))}
    </div>
  );
}

export function Hero({ t }: { t: SiteT }) {
  return (
    <section className="site-hero site-navy" aria-labelledby="site-hero-title">
      <div className="site-wrap site-hero-grid">
        <div className="site-hero-copy">
          <h1 id="site-hero-title">{t("site.hero.title")}</h1>
          <p className="site-hero-lead">{t("site.hero.lead")}</p>
        </div>
        <div className="site-hero-demo">
          <TryYes />
        </div>
        <div className="site-hero-signup">
          <p className="site-mode-label">{t("site.mode.label")}</p>
          <ModeLinks t={t} />
          <p className="site-have-account">
            {t("site.hero.account")} <Link href={SIGN_IN_PATH}>{t("site.nav.signIn")}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
