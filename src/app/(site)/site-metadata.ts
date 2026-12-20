import type { Metadata } from "next";
import { readLang } from "@/components/shell/server";
import { siteT, type SiteKey } from "./messages";

export async function siteMetadata(titleKey: SiteKey, descriptionKey: SiteKey): Promise<Metadata> {
  const lang = await readLang();
  const t = siteT(lang);
  const title = t(titleKey);
  const description = t(descriptionKey);

  return {
    metadataBase: new URL("https://kontix.onrender.com"),
    title,
    description,
    robots: titleKey === "site.maintenance.meta.title" ? { index: false } : undefined,
    openGraph: {
      title,
      description,
      type: "website",
      locale: lang === "sq" ? "sq_AL" : "en_US",
      images: [{ url: `/share/${lang}/${titleKey}.png`, width: 1200, height: 630, alt: title }],
    },
  };
}
