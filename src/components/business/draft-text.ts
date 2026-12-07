// The plain sentences of an AI draft's warnings and of "Pse?" (#214), from the translation files.
// Pure, so the texts can be tested. VAT rates are named, never given as a percentage: the
// percentages are configuration (vat_rates).
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { formatMoney } from "../../lib/money";
import type { DraftWarning, PastEntry, VatRateCode } from "../../modules/documents/types";
import type { Lang, MessageKey, MessageVars } from "../shell/messages";
import { formatDate } from "../ui/postingDate";

type T = (key: MessageKey, vars?: MessageVars) => string;

const RATE: Record<VatRateCode, MessageKey> = {
  standard: "business.documents.rate.standard",
  reduced: "business.documents.rate.reduced",
  zero: "business.documents.rate.zero",
  exempt: "business.documents.rate.exempt",
};

/** One warning in one sentence. */
export function warningText(t: T, w: DraftWarning): string {
  switch (w.code) {
    case "duplicate":
      return w.entryNo && w.entryDate
        ? t("business.documents.warning.duplicate", { entry: w.entryNo, date: formatDate(w.entryDate) })
        : t("business.documents.warning.duplicateWaiting");
    case "vat_rate": {
      const found = w.found.map((r) => t(RATE[r])).join(", ");
      return w.expected
        ? t("business.documents.warning.vatRate", { category: w.category, found, expected: t(RATE[w.expected]) })
        : t("business.documents.warning.vatRateNone", { category: w.category, found });
    }
    case "no_nui":
      return t("business.documents.warning.noNui", { supplier: w.supplier });
    case "unusual_amount":
      return t("business.documents.warning.unusual", { total: formatMoney(w.total), usual: formatMoney(w.usual) });
  }
}

/** "Pse?": the supplier's last entries in one sentence, newest first, with the account in the user's language. */
export function historyText(t: T, lang: Lang, entries: PastEntry[]): string {
  if (!entries.length) return t("business.documents.history.none");
  return entries
    .map((e) => {
      const account = lang === "en" ? (e.accountNameEn ?? e.accountNameSq) : e.accountNameSq;
      const vars = { date: formatDate(e.entryDate), amount: formatMoney(e.total) };
      return account
        ? t("business.documents.history.entry", { ...vars, account })
        : t("business.documents.history.entryNoAccount", vars);
    })
    .join("; ");
}
