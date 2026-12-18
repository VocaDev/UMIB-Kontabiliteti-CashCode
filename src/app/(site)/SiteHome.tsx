import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Icon } from "@/components/shell/icons";
import type { Lang } from "@/components/shell/messages";
import { AskCard } from "./ask";
import { computeChain } from "./chain";
import { originalEntries } from "./chain-sample";
import { SiteFooter, SiteHeader } from "./chrome";
import { euros, invoice } from "./data";
import { HashDemo } from "./hash-demo";
import { Hero, ModeLinks, signUpAs } from "./hero";
import type { SiteT } from "./messages";
import { PlayWhenSeen } from "./motion";
import { Paper } from "./paper";
import { Camera, Laptop, PhoneShot } from "./devices";
import { AppShot } from "./shot";
import { TimeBack } from "./time";
import { SiteIcon } from "./ui-icon";

type Props = { t: SiteT; lang: Lang };

/** Up to three short facts. They stand under the picture: the headline has already said the point. */
function Facts({ items }: { items: string[] }) {
  return (
    <ul className="site-facts" role="list">
      {items.map((item) => <li key={item}><Icon name="check" />{item}</li>)}
    </ul>
  );
}

function Time({ t }: { t: SiteT }) {
  return (
    <section className="site-section" id="kursimi" aria-labelledby="site-save-title">
      <div className="site-wrap site-split">
        <figure className="site-photo" data-play>
          <Image src="/site/img/photo-pile.webp" width={1200} height={1275} alt="" sizes="(min-width: 1000px) 560px, 92vw" />
          <figcaption>{t("site.save.today")}</figcaption>
        </figure>
        <TimeBack />
      </div>
    </section>
  );
}

function Glance({ t, lang }: Props) {
  return (
    <section className="site-section site-glance" aria-labelledby="site-glance-title">
      <div className="site-wrap">
        <div className="site-centre">
          <h2 id="site-glance-title">{t("site.glance.title")}</h2>
          <p>{t("site.glance.text")}</p>
        </div>
        <div className="site-devices" data-play>
          <Laptop name="dashboard" lang={lang} alt={t("site.shot.dashboard")} />
          <PhoneShot name="ceo" lang={lang} alt={t("site.shot.ceo")} />
        </div>
        <Facts items={[t("site.glance.1"), t("site.glance.2"), t("site.glance.3")]} />
      </div>
    </section>
  );
}

// Where the AI found each field on the bill, in percent of the picture.
const FOUND = [
  { key: "supplier", value: invoice.supplier, box: [5.6, 4.6, 37, 5.6] },
  { key: "date", value: invoice.date, box: [82.2, 20.3, 10.3, 3.2] },
  { key: "vat", value: euros(invoice.vat), box: [85.6, 60.7, 7.5, 2.9] },
  { key: "total", value: euros(invoice.total), box: [81.2, 64.5, 12, 3.8] },
] as const;

function Sheet({ t, step, children }: { t: SiteT; step: 1 | 2 | 3; children: ReactNode }) {
  return (
    <li className={`site-sheet site-sheet-${step}`} style={{ "--step": step } as CSSProperties}>
      <div className="site-sheet-copy">
        <span className="site-sheet-number" aria-hidden="true">{step}</span>
        <h3>{t(`site.how.${step}.title`)}</h3>
        <p>{t(`site.how.${step}.text`)}</p>
      </div>
      <div className="site-sheet-stage" data-play>{children}</div>
    </li>
  );
}

// Three sheets that lie on each other while the page scrolls, like the copies of an invoice pad.
function How({ t }: { t: SiteT }) {
  return (
    <section className="site-section site-how" id="si-funksionon" aria-labelledby="site-how-title">
      <div className="site-wrap">
        <h2 className="site-centre" id="site-how-title">{t("site.how.title")}</h2>
        <ol className="site-sheets" role="list">
          <Sheet t={t} step={1}>
            <div className="site-camera" role="img" aria-label={t("site.how.1.alt")}><Camera /></div>
          </Sheet>
          <Sheet t={t} step={2}>
            <div className="site-read" role="img" aria-label={t("site.how.2.alt")}>
              <div className="site-read-paper">
                <Paper name="bill" alt="" sizes="(min-width: 1000px) 460px, 80vw" />
                {FOUND.map(({ key, box: [left, top, width, height] }, index) => (
                  <span className="site-found" key={key}
                    style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`, "--n": index } as CSSProperties} />
                ))}
              </div>
              <div className="site-read-fields">
                {FOUND.map(({ key, value }, index) => (
                  <p key={key} style={{ "--n": index } as CSSProperties}><span>{t(`site.field.${key}`)}</span><b>{value}</b></p>
                ))}
              </div>
            </div>
          </Sheet>
          <Sheet t={t} step={3}><AskCard /></Sheet>
        </ol>
      </div>
    </section>
  );
}

function Accountants({ t, lang }: Props) {
  return (
    <section className="site-section" id="per-kontabiliste" aria-labelledby="site-accountants-title">
      <div className="site-wrap">
        <div className="site-centre">
          <h2 id="site-accountants-title">{t("site.accountants.title")}</h2>
          <p>{t("site.accountants.text")}</p>
        </div>
        <div className="site-screen site-tint" data-play>
          <AppShot name="approve" lang={lang} alt={t("site.shot.approve")} />
          <p className="site-toast" aria-hidden="true">{t("site.accountants.toast")} <b>{t("site.accountants.undo")}</b></p>
        </div>
        <Facts items={[t("site.accountants.1"), t("site.accountants.2"), t("site.accountants.3")]} />
      </div>
    </section>
  );
}

function Owners({ t, lang }: Props) {
  return (
    <section className="site-section" id="per-biznese" aria-labelledby="site-owners-title">
      <div className="site-wrap site-split site-split-copy-first">
        <div className="site-copy">
          <h2 id="site-owners-title">{t("site.owners.title")}</h2>
          <p>{t("site.owners.text")}</p>
          <Facts items={[t("site.owners.1"), t("site.owners.2")]} />
          <Link className="site-button" href={signUpAs("business")}
            aria-label={`${t("site.mode.action")}: ${t("site.mode.business.title")}`}>{t("site.mode.action")}</Link>
        </div>
        <div className="site-owner-stage site-tint" data-play>
          <Paper name="bill" alt="" sizes="300px" />
          <Paper name="receipt" alt="" sizes="180px" />
          <PhoneShot name="summary" lang={lang} alt={t("site.shot.summary")} />
        </div>
      </div>
    </section>
  );
}

function Bank({ t }: { t: SiteT }) {
  return (
    <section className="site-section site-bank" aria-labelledby="site-bank-title">
      <div className="site-wrap">
        <div className="site-centre">
          <h2 id="site-bank-title">{t("site.bank.title")}</h2>
          <p>{t("site.bank.text")}</p>
        </div>
        <div className="site-match" role="img" aria-label={t("site.bank.alt")} data-play>
          <div className="site-match-paper">
            <Paper name="statement" alt="" sizes="(min-width: 760px) 56vw, 92vw" />
            <span className="site-match-box" />
          </div>
          <div className="site-match-paper">
            <Paper name="invoice" alt="" sizes="(min-width: 760px) 36vw, 80vw" />
            <span className="site-match-box" />
          </div>
          <svg className="site-match-line" viewBox="0 0 1240 600" aria-hidden="true"><path d="M660 181C790 181 700 366 830 366H1008" pathLength="1" /></svg>
          <p className="site-ok site-match-chip"><Icon name="check" />{t("site.bank.match")}</p>
        </div>
      </div>
    </section>
  );
}

function Closing({ t, lang }: Props) {
  return (
    <section className="site-section" id="mbyllja" aria-labelledby="site-close-title">
      <div className="site-wrap">
        <div className="site-centre">
          <h2 id="site-close-title">{t("site.close.title")}</h2>
          <p>{t("site.close.text")}</p>
        </div>
        <div className="site-screen site-tint" data-play>
          <AppShot name="month" lang={lang} alt={t("site.shot.month")} />
        </div>
        <Facts items={[t("site.close.1"), t("site.close.2"), t("site.close.3")]} />
      </div>
    </section>
  );
}

async function Security({ t }: { t: SiteT }) {
  const storedChain = await computeChain(originalEntries);
  return (
    <section className="site-section site-navy" id="siguria" aria-labelledby="site-security-title">
      <div className="site-wrap site-security">
        <div className="site-copy">
          <h2 id="site-security-title">{t("site.security.title")}</h2>
          <p>{t("site.security.lead")}</p>
        </div>
        <HashDemo storedChain={storedChain} />
      </div>
    </section>
  );
}

function Questions({ t }: { t: SiteT }) {
  return (
    <section className="site-section" id="pyetje" aria-labelledby="site-questions-title">
      <div className="site-wrap site-faq">
        <h2 id="site-questions-title">{t("site.faq.title")}</h2>
        <div>
          {([3, 7, 1, 4, 5, 6] as const).map((item) => (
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

function Start({ t }: { t: SiteT }) {
  return (
    <section className="site-start" aria-labelledby="site-start-title">
      <div className="site-wrap site-start-grid">
        <div>
          <h2 id="site-start-title">{t("site.closing.title")}</h2>
          <ModeLinks t={t} />
          <p className="site-caption">{t("site.closing.built")} {t("site.closing.course")}</p>
        </div>
        <div className="site-start-papers" aria-hidden="true">
          <Paper name="receipt" alt="" sizes="220px" />
          <Paper name="invoice" alt="" sizes="(min-width: 1000px) 440px, 70vw" />
        </div>
      </div>
    </section>
  );
}

export function SiteHome({ t, lang }: Props) {
  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1}>
        <Hero t={t} />
        <Time t={t} />
        <Glance t={t} lang={lang} />
        <How t={t} />
        <Accountants t={t} lang={lang} />
        <Owners t={t} lang={lang} />
        <Bank t={t} />
        <Closing t={t} lang={lang} />
        <Security t={t} />
        <Questions t={t} />
        <Start t={t} />
      </main>
      <SiteFooter t={t} />
      <PlayWhenSeen />
    </>
  );
}
