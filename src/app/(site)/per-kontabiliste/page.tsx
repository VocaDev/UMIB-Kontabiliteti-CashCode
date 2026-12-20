import { readLang } from "@/components/shell/server";
import { siteT } from "../messages";
import { AccountantsProductPage } from "../product-pages";
import { siteMetadata } from "../site-metadata";

export function generateMetadata() {
  return siteMetadata("site.accountants.meta.title", "site.accountants.meta.description");
}

export default async function AccountantsPage() {
  return <AccountantsProductPage t={siteT(await readLang())} />;
}
