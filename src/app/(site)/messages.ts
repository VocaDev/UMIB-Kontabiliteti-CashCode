import type { Lang } from "@/components/shell/messages";
import en from "@/messages/site.en.json";
import sq from "@/messages/site.sq.json";

export type SiteKey = keyof typeof sq;
const catalogs = {
  sq: sq satisfies Record<keyof typeof en, string>,
  en: en satisfies Record<SiteKey, string>,
};

export function siteT(lang: Lang) {
  return (key: SiteKey): string => catalogs[lang][key];
}

export type SiteT = ReturnType<typeof siteT>;
