import type { ReactNode } from "react";
import Link from "next/link";
import { readLang } from "@/components/shell/server";
import { SIGN_UP_PATH } from "@/modules/tenancy/home";
import { AskCard } from "./ask";
import { SiteFooter, SiteHeader } from "./chrome";
import { PhoneShot } from "./devices";
import { ModeLinks, signUpAs } from "./hero";
import type { SiteKey, SiteT } from "./messages";
import { Paper } from "./paper";
import { AppShot } from "./shot";

type Topic = `site.${"accountants" | "businesses"}.${string}`;
type Block = { [K in SiteKey]: K extends `${infer T extends Topic}.text` ? T : never }[SiteKey];

function Top({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <section className="site-product-hero" aria-labelledby="site-product-title">
      <div className="site-wrap">
        <h1 id="site-product-title">{title}</h1>
        <p className="site-product-lead">{lead}</p>
        {children}
      </div>
    </section>
  );
}

/** One thing the product does, next to a picture of exactly that. */
function Feature({ t, name, children }: { t: SiteT; name: Block; children: ReactNode }) {
  return (
    <section className="site-product-feature">
      <div className="site-product-copy">
        <h2>{t(`${name}.title` as SiteKey)}</h2>
        <p>{t(`${name}.text` as SiteKey)}</p>
      </div>
      <figure>{children}</figure>
    </section>
  );
}

/** The things that need no picture. */
function More({ t, names }: { t: SiteT; names: readonly Block[] }) {
  return (
    <div className="site-product-more">
      {names.map((name) => (
        <section key={name}>
          <h2>{t(`${name}.title` as SiteKey)}</h2>
          <p>{t(`${name}.text` as SiteKey)}</p>
        </section>
      ))}
    </div>
  );
}

function LastCall({ t }: { t: SiteT }) {
  return (
    <section className="site-product-cta site-start" aria-labelledby="site-product-cta-title">
      <div className="site-wrap">
        <h2 id="site-product-cta-title">{t("site.product.cta.title")}</h2>
        <p>{t("site.product.cta.text")}</p>
        <ModeLinks t={t} />
      </div>
    </section>
  );
}

export async function AccountantsProductPage({ t }: { t: SiteT }) {
  const lang = await readLang();
  const signUp = signUpAs("accountant");
  return (
    <>
      <SiteHeader t={t} signUp={signUp} />
      <main id="site-main" tabIndex={-1}>
        <Top title={t("site.accountants.pageTitle")} lead={t("site.accountants.lead")}>
          <Link className="site-button" href={signUp}>{t("site.mode.action")}</Link>
        </Top>
        <div className="site-wrap site-product-features">
          <Feature t={t} name="site.accountants.queue"><AppShot name="approve" lang={lang} alt={t("site.shot.approve")} /></Feature>
          <Feature t={t} name="site.accountants.ceo">
            <div className="site-product-phone"><PhoneShot name="ceo" lang={lang} alt={t("site.shot.ceo")} /></div>
          </Feature>
          <Feature t={t} name="site.accountants.month"><AppShot name="month" lang={lang} alt={t("site.shot.month")} /></Feature>
          <More t={t} names={["site.accountants.bank", "site.accountants.vat", "site.accountants.requests", "site.accountants.reports"]} />
          <p className="site-caption">{t("site.product.note")}</p>
        </div>
        <LastCall t={t} />
      </main>
      <SiteFooter t={t} />
    </>
  );
}

export async function BusinessesProductPage({ t }: { t: SiteT }) {
  const lang = await readLang();
  const signUp = signUpAs("business");
  return (
    <>
      <SiteHeader t={t} signUp={signUp} />
      <main id="site-main" tabIndex={-1}>
        <Top title={t("site.businesses.title")} lead={t("site.businesses.lead")}>
          <Link className="site-button" href={signUp}>{t("site.mode.action")}</Link>
        </Top>
        <div className="site-wrap site-product-features">
          <Feature t={t} name="site.businesses.invoice">
            <div className="site-product-ask site-tint">
              <Paper name="bill" alt="" sizes="260px" />
              <AskCard />
            </div>
          </Feature>
          <Feature t={t} name="site.businesses.month">
            <div className="site-product-phone"><PhoneShot name="summary" lang={lang} alt={t("site.shot.summary")} /></div>
          </Feature>
          <More t={t} names={["site.businesses.entries", "site.businesses.bank", "site.businesses.vat", "site.businesses.accountant"]} />
          <p className="site-caption">{t("site.product.note")}</p>
        </div>
        <LastCall t={t} />
      </main>
      <SiteFooter t={t} />
    </>
  );
}

const INCLUDED = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const EXCLUDED = [1, 2] as const;

export function PricingProductPage({ t }: { t: SiteT }) {
  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1}>
        <Top title={t("site.pricing.title")} lead={t("site.pricing.lead")}>{null}</Top>
        <div className="site-wrap site-pricing-content">
          <article className="site-pricing-plan site-tint">
            <h2>{t("site.pricing.plan.name")}</h2>
            <p className="site-pricing-status">{t("site.pricing.plan.price")}</p>
            <Link className="site-button" href={SIGN_UP_PATH}>{t("site.pricing.access")}</Link>
            <p className="site-caption">{t("site.pricing.finePrint")}</p>
          </article>
          <div className="site-pricing-details">
            <section aria-labelledby="site-pricing-included">
              <h2 id="site-pricing-included">{t("site.pricing.included.title")}</h2>
              <ul role="list">{INCLUDED.map((n) => <li key={n}>{t(`site.pricing.included.${n}`)}</li>)}</ul>
            </section>
            <section aria-labelledby="site-pricing-excluded">
              <h2 id="site-pricing-excluded">{t("site.pricing.excluded.title")}</h2>
              <ul role="list">{EXCLUDED.map((n) => <li key={n}>{t(`site.pricing.excluded.${n}`)}</li>)}</ul>
            </section>
          </div>
        </div>
        <LastCall t={t} />
      </main>
      <SiteFooter t={t} />
    </>
  );
}
