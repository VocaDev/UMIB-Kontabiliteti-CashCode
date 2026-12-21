import { readLang } from "@/components/shell/server";
import { SiteFooter, SiteHeader } from "../chrome";
import { siteT } from "../messages";
import { siteMetadata } from "../site-metadata";
import { GROUPS, findArticle, searchText } from "./articles";
import { HelpSearch } from "./search";

export function generateMetadata() {
  return siteMetadata("site.help.meta.title", "site.help.meta.description");
}

export default async function HelpPage() {
  const lang = await readLang();
  const t = siteT(lang);
  const groups = GROUPS.map(({ title, slugs }) => ({
    title: t(title),
    articles: slugs.flatMap((slug) => {
      const article = findArticle(lang, slug);
      return article ? [{ slug, title: article.title, summary: article.summary, text: searchText(lang, article) }] : [];
    }),
  }));
  return (
    <>
      <SiteHeader t={t} />
      <main id="site-main" tabIndex={-1} className="site-wrap site-help">
        <h1>{t("site.help.title")}</h1>
        <HelpSearch groups={groups} />
      </main>
      <SiteFooter t={t} />
    </>
  );
}
