import { siteT } from "./messages";

const entries = [
  { date: "2026-11-01", displayDate: "01.11.2026", label: "site.chain.rent", cents: 76_700 },
  { date: "2026-11-04", displayDate: "04.11.2026", label: "site.chain.flour", cents: 230_688 },
  { date: "2026-11-18", displayDate: "18.11.2026", label: "site.chain.sale", cents: 279_072 },
  { date: "2026-11-27", displayDate: "27.11.2026", label: "site.chain.internet", cents: 3_500 },
] as const;

const canonicalText = siteT("sq");
export const originalEntries = entries.map((entry) => ({ ...entry, description: canonicalText(entry.label) }));
