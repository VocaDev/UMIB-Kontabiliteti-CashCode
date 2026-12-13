import Image from "next/image";
import { computeChain } from "./chain";
import { originalEntries } from "./chain-sample";
import { SiteHeader, SiteFooter } from "./chrome";
import { SiteGallery } from "./gallery";
import { HashDemo } from "./hash-demo";
import { Hero, ModeLinks } from "./hero";
import { InvoiceViews } from "./invoice-views";
import type { SiteT } from "./messages";
import { RevealSections } from "./motion";
import { ProductFrame } from "./product-image";
import { StorySteps } from "./story";
import { SiteIcon } from "./ui-icon";
import { VatBook } from "./vat-book";
import { SiteVideo } from "./video";

function InvoiceStory({ t }: { t: SiteT }) {
  const copy = ([1, 2, 3, 4] as const).map((step) => ({
    tag: t(`site.story.${step}.tag`),
    title: t(`site.story.${step}.title`),
    text: t(`site.story.${step}.text`),
  }));

  return (
    <section className="site-section site-story" id="si-funksionon" aria-labelledby="site-story-title">
      <div className="site-wrap">
        <div className="site-section-intro" data-site-reveal>
          <h2 id="site-story-title">{t("site.story.title")}</h2>
          <p>{t("site.story.lead")}</p>
        </div>
        <StorySteps
          copy={copy}
          approvalCaption={t("site.story.1.caption")}
          sealLabel={t("site.video.seal")}
          journal={<ProductFrame name="desk-entry-invoice" alt={t("site.image.desk-entry-invoice")}
            sizes="(min-width: 1320px) 780px, (min-width: 1024px) 62vw, 91vw" />}
          summary={<ProductFrame name="desk-crop-summary" alt={t("site.image.desk-crop-summary")}
            sizes="(min-width: 1320px) 780px, (min-width: 1024px) 62vw, 91vw" />}
        />
      </div>
    </section>
  );
}

function VatSection({ t }: { t: SiteT }) {
  return (
    <section className="site-section site-vat" aria-labelledby="site-vat-title">
      <div className="site-wrap site-vat-layout" data-site-reveal>
        <div className="site-vat-copy">
          <h2 id="site-vat-title">{t("site.vat.title")}</h2>
          <p>{t("site.vat.text")}</p>
        </div>
        <VatBook t={t} />
      </div>
    </section>
  );
}

async function SecuritySection({ t }: { t: SiteT }) {
  const storedChain = await computeChain(originalEntries);

  return (
    <section className="site-section site-navy site-security" id="siguria" aria-labelledby="site-security-title">
      <div className="site-wrap">
        <div className="site-section-intro" data-site-reveal>
          <h2 id="site-security-title">{t("site.security.title")}</h2>
          <p>{t("site.security.lead")}</p>
        </div>
        <HashDemo storedChain={storedChain} />
        <ul className="site-security-facts" role="list">
          {([1, 2, 3] as const).map((fact) => <li key={fact}>{t(`site.security.fact${fact}`)}</li>)}
        </ul>
      </div>
    </section>
  );
}

function ManualEntrySection({ t }: { t: SiteT }) {
  return (
    <section className="site-section site-mist" id="me-dore" aria-labelledby="site-manual-title">
      <div className="site-wrap site-manual-layout">
        <div className="site-section-intro" data-site-reveal>
          <h2 id="site-manual-title">{t("site.manual.title")}</h2>
          <p>{t("site.manual.text")}</p>
        </div>
        <div className="site-manual-media">
          <SiteVideo name="expense-phone" />
          <div className="site-manual-photo-frame">
            <Image className="site-manual-photo" src="/site/img/photo-hands.webp"
              width={1600} height={1068} sizes="(min-width: 1320px) 475px, (min-width: 1024px) 37vw, (min-width: 640px) 55vw, 92vw"
              alt={t("site.photo.hands")} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Questions({ t }: { t: SiteT }) {
  return (
    <section className="site-section site-mist" id="pyetje" aria-labelledby="site-questions-title">
      <div className="site-wrap site-faq" data-site-reveal>
        <h2 id="site-questions-title">{t("site.faq.title")}</h2>
        <div>
          {([1, 2, 3, 4, 5, 6, 7] as const).map((item) => (
            <details key={item}>
              <summary>{t(`site.faq.${item}.q`)}<SiteIcon name="next" /></summary>
              <p>{t(`site.faq.${item}.a`)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Closing({ t }: { t: SiteT }) {
  return (
    <section className="site-navy site-closing" aria-labelledby="site-closing-title">
      <div className="site-closing-visual">
        <Image className="site-closing-photo" src="/site/img/photo-mitrovica.webp"
          width={2000} height={1333} sizes="(min-width: 1024px) 48vw, 100vw"
          alt={t("site.photo.mitrovica")} />
      </div>
      <div className="site-wrap site-closing-inner" data-site-reveal>
        <h2 id="site-closing-title">{t("site.closing.title")}</h2>
        <ModeLinks t={t} />
        <p><strong>{t("site.closing.built")}</strong><br />{t("site.closing.course")}</p>
      </div>
    </section>
  );
}

export function SiteHome({ t }: { t: SiteT }) {
  return (
    <>
      <SiteHeader t={t} isHome />
      <main id="site-main" tabIndex={-1}>
        <Hero t={t} />
        <InvoiceStory t={t} />
        <InvoiceViews t={t} />
        <VatSection t={t} />
        <SecuritySection t={t} />
        <ManualEntrySection t={t} />
        <section className="site-section" aria-labelledby="site-gallery-title">
          <SiteGallery />
        </section>
        <Questions t={t} />
        <Closing t={t} />
      </main>
      <SiteFooter t={t} isHome />
      <RevealSections />
    </>
  );
}

