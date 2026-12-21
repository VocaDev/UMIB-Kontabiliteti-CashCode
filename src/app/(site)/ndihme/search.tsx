"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useI18n } from "@/components/shell/i18n";
import { siteT } from "../messages";
import { SiteIcon } from "../ui-icon";
import { matches } from "./match";

type Entry = { slug: string; title: string; summary: string; text: string };

/** The list of guides with a search over their whole text. Without JavaScript the full list still shows. */
export function HelpSearch({ groups }: { groups: { title: string; articles: Entry[] }[] }) {
  const t = siteT(useI18n().lang);
  const id = useId();
  const [query, setQuery] = useState("");
  const shown = groups
    .map((group) => ({ ...group, articles: group.articles.filter(({ text }) => matches(text, query)) }))
    .filter(({ articles }) => articles.length > 0);
  const count = shown.reduce((sum, { articles }) => sum + articles.length, 0);

  return (
    <>
      <search className="site-help-search">
        <label htmlFor={id}>{t("site.help.search")}</label>
        <input id={id} type="search" value={query} maxLength={80} autoComplete="off" placeholder={t("site.help.searchHint")}
          onChange={(event) => setQuery(event.target.value)} />
        <p className="site-sr" role="status">{query.trim() && count > 0 ? `${t("site.help.found")} ${count}` : ""}</p>
      </search>
      {count === 0 && <p className="site-help-none" role="status">{t("site.help.none")}</p>}
      <div className="site-help-groups">
        {shown.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h2>{group.title}</h2>
            <ul role="list">
              {group.articles.map((article) => (
                <li key={article.slug}>
                  <Link href={`/ndihme/${article.slug}`}>
                    <span><b>{article.title}</b><span>{article.summary}</span></span>
                    <SiteIcon name="next" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
