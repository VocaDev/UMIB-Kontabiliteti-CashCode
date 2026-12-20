import { readLang } from "@/components/shell/server";
import { siteT } from "../messages";
import { PricingProductPage } from "../product-pages";
import { siteMetadata } from "../site-metadata";

export function generateMetadata() {
  return siteMetadata("site.pricing.meta.title", "site.pricing.meta.description");
}

export default async function PricingPage() {
  return <PricingProductPage t={siteT(await readLang())} />;
}
