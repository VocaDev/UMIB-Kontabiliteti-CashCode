import { readLang } from "@/components/shell/server";
import { siteT } from "./messages";
import { SiteHome } from "./SiteHome";
import { siteMetadata } from "./site-metadata";

export function generateMetadata() {
  return siteMetadata("site.meta.title", "site.meta.description");
}

export default async function HomePage() {
  const lang = await readLang();
  return <SiteHome t={siteT(lang)} lang={lang} />;
}
