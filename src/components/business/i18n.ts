// Translation helpers for the server components of the own-business and books screens.
import type { Metadata } from "next";
import { translate, type Lang, type MessageKey, type MessageVars } from "@/components/shell/messages";
import { readLang } from "@/components/shell/server";
import type { Text } from "@/lib/demo";
import type { Period } from "@/modules/periods/calendar";

export type T = (key: MessageKey, vars?: MessageVars) => string;

export async function serverT(): Promise<{ lang: Lang; t: T }> {
  const lang = await readLang();
  return { lang, t: (key, vars) => translate(lang, key, vars) };
}

/** "Përmbledhja · Kontix", in the user's language. */
export async function pageMetadata(titleKey: MessageKey): Promise<Metadata> {
  const { t } = await serverT();
  return { title: t("app.pageTitle", { page: t(titleKey) }) };
}

/** Content written in both languages, such as the AI's questions. */
export const pick = (lang: Lang, text: Text) => text[lang];

/** 2026-10-31 becomes 31.10.2026 (notes/product-spec.md, section 9). */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.slice(0, 10).split("-");
  return `${day}.${month}.${year}`;
}

/** "tetor 2026" or "October 2026". */
export const monthName = (t: T, period: Period) => `${t(`month.${period.month}` as MessageKey)} ${period.year}`;
