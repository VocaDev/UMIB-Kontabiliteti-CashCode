// The help centre (#246). The texts are in src/messages/help.{sq,en}.json. A {key} in a text is a button, a field
// or a page of the app: it is read from the app's own messages, so the guide always shows the name on the screen.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { translate, type Lang, type MessageKey } from "../../../components/shell/messages";
import type { Article as Slug } from "../../../components/shell/help";
import en from "../../../messages/help.en.json";
import sq from "../../../messages/help.sq.json";
import { fold } from "./match";

export type Article = { title: string; summary: string; needs: string[]; steps: string[]; fails: string[] };

const CATALOGS: Record<Lang, Record<Slug, Article>> = { sq, en };

export const GROUPS = [
  { title: "site.help.owners", slugs: ["hapat-e-pare", "fature-me-foto", "shpenzim-ose-shitje", "arketo-dhe-paguaj", "banka",
    "tvsh-ne-edi", "mbyll-muajin", "ndreq-nje-gabim", "drejtori-dhe-kontabilisti"] },
  { title: "site.help.accountants", slugs: ["shto-nje-klient", "miratoni-draftet", "kerkoni-nje-dokument", "mbyll-muajin-e-klientit"] },
] as const satisfies readonly { title: MessageKey; slugs: readonly Slug[] }[];

export const SLUGS: readonly Slug[] = GROUPS.flatMap((group) => [...group.slugs]);

export function findArticle(lang: Lang, slug: string): (Article & { slug: Slug }) | null {
  const known = SLUGS.find((value) => value === slug);
  return known ? { slug: known, ...CATALOGS[lang][known] } : null;
}

/** The name as it stands on the screen, without a count: "Mirato të gjitha të sigurtat ({count})". */
export const screenName = (lang: Lang, key: string) =>
  translate(lang, key as MessageKey).replace(/\s*\(\{\w+\}\)/g, "").replace(/^\+ /, "+\u00a0").trim();

export type Part = { text: string; name: boolean };

/** A text cut into plain parts and names from the screen. */
export function parts(lang: Lang, text: string): Part[] {
  return text.split(/(\{[\w.-]+\})/).filter(Boolean).map((part) =>
    part.startsWith("{") ? { text: screenName(lang, part.slice(1, -1)), name: true } : { text: part, name: false });
}

/** Everything the search looks through in one article. */
export function searchText(lang: Lang, { title, summary, needs, steps, fails }: Article) {
  return fold([title, summary, ...needs, ...steps, ...fails].map((text) => parts(lang, text).map((part) => part.text).join("")).join(" "));
}
