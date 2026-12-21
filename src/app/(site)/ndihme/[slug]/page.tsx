import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Lang } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { SiteFooter, SiteHeader } from "../../chrome";
import { siteT } from "../../messages";
import { metadataFor } from "../../site-metadata";
import { GROUPS, findArticle, parts } from "../articles";

export async function generateMetadata({ params }: PageProps<"/ndihme/[slug]">): Promise<Metadata> {
  const lang = await readLang();
  const article = findArticle(lang, (await params).slug);
  return article ? metadataFor(lang, article.title, article.summary, "site.help.meta.title") : {};
}

/** A text of a guide: the names of buttons and pages stand out, as on the screen. */
function Text({ lang, children }: { lang: Lang; children: string }) {
  return parts(lang, children).map((part, index) => part.name ? <strong key={index}>{part.text}</strong> : part.text);
}

export default async function ArticlePage({ params }: PageProps<"/ndihme/[slug]">) {
  const lang = await readLang();
  const t = siteT(lang);
  const article = findArticle(lang, (await params).slug);
  if (!article) notFound();
  const group = GROUPS.find(({ slugs }) => (slugs as readonly string[]).includes(article.slug));

  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1} className="site-help-article">
        <Link href="/ndihme" className="site-text-link">{t("site.help.back")}</Link>
        <h1>{article.title}</h1>
        <p className="site-legal-intro">{article.summary}</p>

        <section className="site-help-needs" aria-labelledby="help-needs">
          <h2 id="help-needs">{t("site.help.needs")}</h2>
          <ul>{article.needs.map((text) => <li key={text}><Text lang={lang}>{text}</Text></li>)}</ul>
        </section>

        <section aria-labelledby="help-steps">
          <h2 id="help-steps">{t("site.help.steps")}</h2>
          <ol role="list">
            {article.steps.map((text, index) => (
              <li key={text}><span aria-hidden="true">{index + 1}</span><p><Text lang={lang}>{text}</Text></p></li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="help-fails">
          <h2 id="help-fails">{t("site.help.fails")}</h2>
          <ul>{article.fails.map((text) => <li key={text}><Text lang={lang}>{text}</Text></li>)}</ul>
        </section>

        {group && (
          <nav className="site-help-more" aria-labelledby="help-more">
            <h2 id="help-more">{t("site.help.more")}</h2>
            {group.slugs.filter((slug) => slug !== article.slug).map((slug) => (
              <Link key={slug} href={`/ndihme/${slug}`} className="site-text-link">{findArticle(lang, slug)?.title}</Link>
            ))}
          </nav>
        )}
      </main>
      <SiteFooter t={t} />
    </>
  );
}
