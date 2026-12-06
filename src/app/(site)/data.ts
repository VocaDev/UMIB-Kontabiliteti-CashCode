import { formatMoney } from "../../lib/money";

export const invoice = {
  supplier: "Elektra Rinia Sh.a.",
  total: "212.48",
  vat: "15.74",
  date: "28.11.2026",
  isoDate: "2026-11-28",
  lines: [
    { code: "6200", name: "site.views.electricity", debit: "196.74", credit: null },
    { code: "4710", name: "site.views.deductible", debit: "15.74", credit: null },
    { code: "4010", name: "site.views.domestic", debit: null, credit: "212.48" },
  ],
} as const;

// "Ndrysho" in the hero card: what the visitor says the invoice was. Same amounts, another expense account.
export type EntryCategory = "electricity" | "other";
const otherExpense = { code: "6840", name: "site.views.other", debit: "196.74", credit: null } as const;

export function entryLines(category: EntryCategory) {
  return category === "other" ? ([otherExpense, ...invoice.lines.slice(1)] as const) : invoice.lines;
}

// Amounts from the sample company's sales book, in cents.
export const vatBook = {
  rows: [
    { date: "05.10.2026", number: "SH-2026-0005", buyer: "Hotel Bjeshka Sh.p.k.", net: 238_000, vat: 19_040 },
    { date: "12.10.2026", number: "SH-2026-0006", buyer: "Market Fusha Sh.p.k.", net: 183_520, vat: 14_682 },
    { date: "19.10.2026", number: "SH-2026-0007", buyer: "Restorant Liqeni Sh.p.k.", net: 184_000, vat: 33_120 },
    { date: "27.10.2026", number: "SH-2026-0008", buyer: "Kafe Ura Sh.p.k.", net: 86_450, vat: 15_561 },
  ],
  net: 691_970,
  sales: 82_403,
  purchases: 35_322,
  due: 47_081,
} as const;

export function euros(amount: Parameters<typeof formatMoney>[0]) {
  return amount == null ? formatMoney(amount) : `${formatMoney(amount)} €`;
}

export const gallery = [
  "phone-ai", "desk-sales", "desk-journal", "phone-month-sealed", "desk-reports",
  "phone-reports", "desk-verification", "phone-expense-form", "desk-expenses", "desk-month-sealed",
] as const;

export type GalleryScreenshot = (typeof gallery)[number];
export type Screenshot = GalleryScreenshot | "desk-crop-summary" | "desk-entry-invoice";
