import { formatMoney } from "../../lib/money";

// The bill in the demo. Made up, like every name and amount on the website.
export const invoice = {
  supplier: "Elektra Rinia Sh.a.",
  nui: "811299052",
  number: "ER-1163",
  buyer: "Pastiçeri Teuta Sh.p.k.",
  date: "11.12.2026",
  net: "196.74",
  vat: "15.74",
  total: "212.48",
  lines: [
    { code: "6200", name: "site.entry.electricity", debit: "196.74", credit: null },
    { code: "4710", name: "site.entry.deductible", debit: "15.74", credit: null },
    { code: "4010", name: "site.entry.domestic", debit: null, credit: "212.48" },
  ],
} as const;

export function euros(amount: Parameters<typeof formatMoney>[0]) {
  return amount == null ? formatMoney(amount) : `${formatMoney(amount)} €`;
}

// Screens of the app in public/site/img: shot-{name}-{lang}-light[-phone].webp
export type Shot = "approve" | "month" | "summary" | "ceo";

// Older screens. The home page no longer shows them; the product pages (#248) do.
export type Screenshot = "phone-ai" | "desk-sales" | "desk-journal" | "desk-reports" | "phone-expense-form"
  | "desk-month-sealed" | "desk-crop-summary";
