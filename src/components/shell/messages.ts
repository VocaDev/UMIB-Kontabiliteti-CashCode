
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import siteEn from "../../messages/site.en.json";
import siteSq from "../../messages/site.sq.json";

export const LANGS = ["sq", "en"] as const;
export type Lang = (typeof LANGS)[number];

const SQ = { ...sq, ...siteSq };
const EN = { ...en, ...siteEn };

export type Messages = typeof SQ;
export type MessageKey = keyof Messages;
export type MessageVars = Record<string, string | number>;

// Each file must contain every key of the other, or the type check fails.
const MESSAGES: Record<Lang, Messages> = {
  sq: SQ satisfies Record<keyof typeof EN, string>,
  en: EN satisfies Record<MessageKey, string>,
};

// Looks up a UI string and fills in {placeholders}.
export function translate(lang: Lang, key: MessageKey, vars?: MessageVars): string {
  let text: string = MESSAGES[lang][key];
  for (const [name, value] of Object.entries(vars ?? {})) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}
