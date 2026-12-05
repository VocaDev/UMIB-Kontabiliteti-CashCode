import type { Metadata } from "next";
import { readLang } from "@/components/shell/server";
import { siteT } from "./messages";
import { SiteHome } from "./SiteHome";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await readLang();
  const t = siteT(lang);
  const title = t("site.meta.title");
  const description = t("site.meta.description");

  return {
    metadataBase: new URL("https://kontix.onrender.com"),
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      locale: lang === "sq" ? "sq_AL" : "en_US",
      images: [{
        url: "/site/img/desk-crop-summary.webp",
        width: 1600,
        height: 884,
        alt: t("site.image.desk-crop-summary"),
      }],
    },
  };
}

export default async function HomePage() {
  return <SiteHome t={siteT(await readLang())} />;
}
