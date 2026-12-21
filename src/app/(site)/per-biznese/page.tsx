import { readLang } from "@/components/shell/server";
import { siteT } from "../messages";
import { BusinessesProductPage } from "../product-pages";
import { siteMetadata } from "../site-metadata";

export function generateMetadata() {
  return siteMetadata("site.businesses.meta.title", "site.businesses.meta.description");
}

export default async function BusinessesPage() {
  return <BusinessesProductPage t={siteT(await readLang())} />;
}
