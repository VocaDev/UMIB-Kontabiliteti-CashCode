import { SiteFooter, SiteHeader } from "./chrome";
import { SUPPORT_EMAIL } from "./contact";
import type { Screenshot } from "./data";
import { ModeLinks } from "./hero";
import { ProductImage, ProductFrame } from "./product-image";
import type { SiteKey, SiteT } from "./messages";

type ProductFeature = {
  title: SiteKey;
  text: SiteKey;
  screenshot: Screenshot;
  alt: SiteKey;
};

type ProductContent = {
  eyebrow: SiteKey;
  title: SiteKey;
  lead: SiteKey;
  features: readonly ProductFeature[];
};

const accountants: ProductContent = {
  eyebrow: "site.accountants.eyebrow",
  title: "site.accountants.title",
  lead: "site.accountants.lead",
  features: [
    {
      title: "site.accountants.journal.title",
      text: "site.accountants.journal.text",
      screenshot: "desk-journal",
      alt: "site.image.desk-journal",
    },
    {
      title: "site.accountants.reports.title",
      text: "site.accountants.reports.text",
      screenshot: "desk-reports",
      alt: "site.image.desk-reports",
    },
    {
      title: "site.accountants.month.title",
      text: "site.accountants.month.text",
      screenshot: "desk-month-sealed",
      alt: "site.image.desk-month-sealed",
    },
  ],
};

const businesses: ProductContent = {
  eyebrow: "site.businesses.eyebrow",
  title: "site.businesses.title",
  lead: "site.businesses.lead",
  features: [
    {
      title: "site.businesses.invoice.title",
      text: "site.businesses.invoice.text",
      screenshot: "phone-ai",
      alt: "site.image.phone-ai.alt",
    },
    {
      title: "site.businesses.entries.title",
      text: "site.businesses.entries.text",
      screenshot: "phone-expense-form",
      alt: "site.image.phone-expense-form",
    },
    {
      title: "site.businesses.month.title",
      text: "site.businesses.month.text",
      screenshot: "desk-crop-summary",
      alt: "site.image.desk-crop-summary",
    },
    {
      title: "site.businesses.accountant.title",
      text: "site.businesses.accountant.text",
      screenshot: "desk-sales",
      alt: "site.image.desk-sales",
    },
  ],
};

function ProductScreenshots({ t, content }: { t: SiteT; content: ProductContent }) {
  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1} className="site-product-page">
        <section className="site-product-hero site-navy" aria-labelledby="site-product-title">
          <div className="site-wrap">
            <p className="site-product-eyebrow">{t(content.eyebrow)}</p>
            <h1 id="site-product-title">{t(content.title)}</h1>
            <p className="site-product-lead">{t(content.lead)}</p>
          </div>
        </section>
        <div className="site-wrap site-product-features">
          {content.features.map((feature, index) => {
            const phone = feature.screenshot.startsWith("phone-");
            const sizes = phone
              ? "(min-width: 1024px) 270px, (min-width: 640px) 40vw, 72vw"
              : "(min-width: 1024px) 58vw, 92vw";

            return (
              <section className="site-product-feature" key={feature.title}
                aria-labelledby={`site-product-feature-${index + 1}`}>
                <div className="site-product-copy">
                  <p className="site-product-number">{String(index + 1).padStart(2, "0")}</p>
                  <h2 id={`site-product-feature-${index + 1}`}>{t(feature.title)}</h2>
                  <p>{t(feature.text)}</p>
                </div>
                <figure className={phone ? "site-phone site-product-phone" : undefined}>
                  {phone
                    ? <ProductImage name={feature.screenshot} alt={t(feature.alt)} sizes={sizes}
                      fetchPriority={index === 0 ? "high" : undefined} />
                    : <ProductFrame name={feature.screenshot} alt={t(feature.alt)} sizes={sizes}
                      fetchPriority={index === 0 ? "high" : undefined} />}
                </figure>
              </section>
            );
          })}
          {content === accountants && (
            <div className="grid gap-8 py-10 sm:grid-cols-2">
              {(["queue", "requests", "ceo", "vat"] as const).map((key) => (
                <section key={key} className="site-product-copy">
                  <h2>{t(`site.accountants.${key}.title`)}</h2>
                  <p>{t(`site.accountants.${key}.text`)}</p>
                </section>
              ))}
            </div>
          )}
          <p className="site-caption site-product-note">{t("site.gallery.note")}</p>
        </div>
        <section className="site-product-cta site-navy" aria-labelledby="site-product-cta-title">
          <div className="site-wrap">
            <h2 id="site-product-cta-title">{t("site.product.cta.title")}</h2>
            <p>{t("site.product.cta.text")}</p>
            <ModeLinks t={t} />
          </div>
        </section>
      </main>
      <SiteFooter t={t} />
    </>
  );
}

export function AccountantsProductPage({ t }: { t: SiteT }) {
  return <ProductScreenshots t={t} content={accountants} />;
}

export function BusinessesProductPage({ t }: { t: SiteT }) {
  return <ProductScreenshots t={t} content={businesses} />;
}

const includedItems = [
  "site.pricing.included.1",
  "site.pricing.included.2",
  "site.pricing.included.3",
  "site.pricing.included.4",
  "site.pricing.included.5",
  "site.pricing.included.6",
  "site.pricing.included.7",
  "site.pricing.included.8",
  "site.pricing.included.9",
] as const satisfies readonly SiteKey[];

const excludedItems = [
  "site.pricing.excluded.1",
  "site.pricing.excluded.2",
] as const satisfies readonly SiteKey[];

export function PricingProductPage({ t }: { t: SiteT }) {
  const emailHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t("site.pricing.email.subject"))}`
    + `&body=${encodeURIComponent(t("site.pricing.email.body"))}`;

  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1} className="site-product-page">
        <section className="site-product-hero site-navy" aria-labelledby="site-pricing-title">
          <div className="site-wrap">
            <p className="site-product-eyebrow">{t("site.pricing.eyebrow")}</p>
            <h1 id="site-pricing-title">{t("site.pricing.title")}</h1>
            <p className="site-product-lead">{t("site.pricing.lead")}</p>
          </div>
        </section>
        <div className="site-wrap site-pricing-content">
          <article className="site-pricing-plan">
            <p className="site-product-eyebrow">{t("site.pricing.plan.label")}</p>
            <h2>{t("site.pricing.plan.name")}</h2>
            <p className="site-pricing-status">{t("site.pricing.plan.price")}</p>
            <a className="site-pricing-access" href={emailHref}>{t("site.pricing.access")}</a>
            <p className="site-pricing-fine-print">{t("site.pricing.finePrint")}</p>
          </article>
          <div className="site-pricing-details">
            <section aria-labelledby="site-pricing-included">
              <h2 id="site-pricing-included">{t("site.pricing.included.title")}</h2>
              <ul className="site-pricing-list">
                {includedItems.map((key) => <li key={key}>{t(key)}</li>)}
              </ul>
            </section>
            <section aria-labelledby="site-pricing-excluded">
              <h2 id="site-pricing-excluded">{t("site.pricing.excluded.title")}</h2>
              <ul className="site-pricing-list site-pricing-excluded">
                {excludedItems.map((key) => <li key={key}>{t(key)}</li>)}
              </ul>
            </section>
          </div>
        </div>
        <section className="site-product-cta site-navy" aria-labelledby="site-product-cta-title">
          <div className="site-wrap">
            <h2 id="site-product-cta-title">{t("site.product.cta.title")}</h2>
            <p>{t("site.product.cta.text")}</p>
            <ModeLinks t={t} />
          </div>
        </section>
      </main>
      <SiteFooter t={t} />
    </>
  );
}
