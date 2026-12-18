import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Icon } from "@/components/shell/icons";
import { SIGN_UP_PATH } from "@/modules/tenancy/home";
import { euros, invoice } from "./data";
import type { SiteT } from "./messages";
import { Paper } from "./paper";

const MODES = ["accountant", "business"] as const;

export function signUpAs(mode: (typeof MODES)[number]) {
  return `${SIGN_UP_PATH}?mode=${mode}`;
}

/** The two ways to start. The product pages use it too. */
export function ModeLinks({ t }: { t: SiteT }) {
  return (
    <div className="site-modes">
      {MODES.map((mode) => (
        <Link key={mode} href={signUpAs(mode)} className="site-button">{t(`site.mode.${mode}.title`)}</Link>
      ))}
    </div>
  );
}

const FIELDS = [
  ["site.field.supplier", invoice.supplier],
  ["site.field.vat", euros(invoice.vat)],
  ["site.field.total", euros(invoice.total)],
] as const;

// A bill goes into the card, the card fills in, "Po" is pressed. It plays once; the last state stays.
export function Hero({ t }: { t: SiteT }) {
  return (
    <section className="site-hero" aria-labelledby="site-hero-title">
      <div className="site-wrap site-hero-grid">
        <div className="site-hero-copy">
          <h1 id="site-hero-title"><span>{t("site.hero.title")}</span> <span>{t("site.hero.titleYes")}</span></h1>
          <p>{t("site.hero.lead")}</p>
          <ModeLinks t={t} />
          <p className="site-hero-note">{t("site.hero.note")}</p>
        </div>
        <div className="site-hero-stage">
          <Image className="site-hero-photo" src="/site/img/photo-freelancer.webp" width={1500} height={1305} alt=""
            sizes="(min-width: 1000px) 680px, 92vw" loading="eager" fetchPriority="high" />
          <Paper name="receipt" alt="" sizes="160px" eager />
          <Paper name="bill" alt="" sizes="300px" eager />
          <div className="site-hero-card" role="img" aria-label={t("site.hero.cardAlt")}>
            <p className="site-hero-card-title">{t("site.demo.label")}</p>
            {FIELDS.map(([label, value], index) => (
              <p className="site-hero-field" key={label} style={{ "--n": index } as CSSProperties}><span>{t(label)}</span><b>{value}</b></p>
            ))}
            <div className="site-hero-answer">
              <span className="site-hero-yes">{t("site.demo.yes")}</span>
              <span className="site-ok"><Icon name="check" />{t("site.demo.posted")}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
