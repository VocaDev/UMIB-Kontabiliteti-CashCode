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

// The sentences services/ai/kontix_ai/drafting.py writes into a draft's question and reason, in Albanian. Here each is
// shown in the reader's language; a sentence that isn't one of these (an older draft) is shown as it was written.
const QUESTION = /^(.+), ([^,]+(?:,\d\d)? \S+): e regjistrojmë te "(.+)"\?$/;
const SAME_CATEGORY = "E njëjta kategori si herën e fundit nga ky furnitor. ";
const REASONS: [RegExp, MessageKey][] = [
  [/^NUI i lëshuesit është i kompanisë suaj/, "draft.reason.ownInvoice"],
  [/^furnitor i ri ose pa kategori të konfirmuar, kategoria "(.+)" është propozim$/, "draft.reason.newSupplier"],
  [/^leximi ka paralajmërime/, "draft.reason.warnings"],
  [/^besueshmëri e ulët në/, "draft.reason.unsure"],
  [/^mund të jetë dublikat/, "draft.reason.duplicate"],
  [/^valuta është (.+), jo (.+)$/, "draft.reason.currency"],
  [/^data nuk u lexua/, "draft.reason.noDate"],
  [/^data është në një muaj të mëparshëm$/, "draft.reason.earlierMonth"],
  [/^shumat nuk u kthyen në regjistrim/, "draft.reason.amounts"],
  [/^kodi i TVSH-së i herës së fundit/, "draft.reason.vatChanged"],
  [/^TVSH (.+)%: /, "draft.reason.vatCode"],
  [/^shuma kalon kufirin/, "draft.reason.limit"],
];

/** The AI's question about a bill, in the reader's language. `account` is where the amount goes, by its name. */
export function questionText(t: T, question: string, account: string | null): string {
  if (question === "Kjo është faturë shitjeje?") return t("draft.question.ownInvoice");
  const found = QUESTION.exec(question);
  return found ? t("draft.question.book", { supplier: found[1], amount: found[2], category: account ?? found[3] }) : question;
}

/** "Pse?": what the AI's rules said about the draft, one sentence each. */
export function reasonText(t: T, reason: string, account: string | null): string[] {
  const same = reason.startsWith(SAME_CATEGORY);
  const rest = same ? reason.slice(SAME_CATEGORY.length) : reason;
  const start = same ? [t("draft.reason.sameCategory")] : [];
  if (rest === "Shuma, TVSH dhe data përputhen me dokumentin.") return [...start, t("draft.reason.match")];
  const checks = /^Kërkon kontroll: (.+)\.$/.exec(rest)?.[1].split("; ");
  const known = checks?.map((check) => {
    for (const [pattern, key] of REASONS) {
      const found = pattern.exec(check);
      if (found) return t(key, { a: key === "draft.reason.newSupplier" ? account ?? found[1] : found[1] ?? "", b: found[2] ?? "" });
    }
    return null;
  });
  return known && !known.includes(null) ? [...start, ...(known as string[])] : [...start, rest];
}
