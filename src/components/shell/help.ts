import type { Section } from "./nav-config";

// Which guide of /ndihme (#246) explains a page of the app. One line per page; a page without one opens the index.
export type Article = "hapat-e-pare" | "fature-me-foto" | "shpenzim-ose-shitje" | "arketo-dhe-paguaj" | "banka" | "tvsh-ne-edi"
  | "mbyll-muajin" | "ndreq-nje-gabim" | "drejtori-dhe-kontabilisti"
  | "shto-nje-klient" | "miratoni-draftet" | "kerkoni-nje-dokument" | "mbyll-muajin-e-klientit";

export const PAGE_HELP: Partial<Record<Section, Article>> = {
  "business-summary": "fature-me-foto",
  "business-documents": "fature-me-foto",
  sales: "arketo-dhe-paguaj",
  expenses: "shpenzim-ose-shitje",
  "business-bank": "banka",
  month: "mbyll-muajin",
  journal: "ndreq-nje-gabim",
  summary: "drejtori-dhe-kontabilisti",
  "send-documents": "drejtori-dhe-kontabilisti",
  clients: "shto-nje-klient",
  approve: "miratoni-draftet",
  documents: "kerkoni-nje-dokument",
  bank: "banka",
  reconciliation: "banka",
  vat: "tvsh-ne-edi",
  periods: "mbyll-muajin-e-klientit",
};

export function helpHref(section: Section | null) {
  const article = section && PAGE_HELP[section];
  return article ? `/ndihme/${article}` : "/ndihme";
}
