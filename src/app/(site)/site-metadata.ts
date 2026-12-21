import type { Metadata } from "next";
import type { Lang } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import { siteT, type SiteKey } from "./messages";

export async function siteMetadata(titleKey: SiteKey, descriptionKey: SiteKey): Promise<Metadata> {
  const lang = await readLang();
  const t = siteT(lang);
  return metadataFor(lang, t(titleKey), t(descriptionKey), titleKey);
}

/** `card` names the share picture, one of the titles in share/[lang]/[card]/route.tsx. */
export function metadataFor(lang: Lang, page: string, description: string, card: SiteKey): Metadata {
  const title = page.includes("Kontix") ? page : `${page} · Kontix`;
  return {
    metadataBase: new URL("https://kontix.onrender.com"),
    title,
    description,
    robots: card === "site.maintenance.meta.title" ? { index: false } : undefined,
    openGraph: {
      title,
      description,
      type: "website",
      locale: lang === "sq" ? "sq_AL" : "en_US",
      images: [{ url: `/share/${lang}/${card}.png`, width: 1200, height: 630, alt: title }],
    },
  };
}
