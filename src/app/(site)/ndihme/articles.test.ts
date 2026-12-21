import { describe, expect, it } from "vitest";
import { translate, type MessageKey } from "../../../components/shell/messages";
import { helpHref, PAGE_HELP } from "../../../components/shell/help";
import { SECTIONS, type Section } from "../../../components/shell/nav-config";
import { SLUGS, findArticle, parts, screenName, searchText } from "./articles";
import { matches } from "./match";

const keys = (texts: string[]) => texts.map((text) => [...text.matchAll(/\{([\w.-]+)\}/g)].map(([, key]) => key));

describe("the guides of /ndihme", () => {
  it.each(SLUGS)("%s has the same shape and names the same buttons in both languages", (slug) => {
    const sq = findArticle("sq", slug)!, en = findArticle("en", slug)!;
    for (const part of ["needs", "steps", "fails"] as const) {
      expect(en[part]).toHaveLength(sq[part].length);
      // The order of the words may differ, the buttons of a step may not.
      expect(keys(en[part]).map((step) => step.toSorted())).toEqual(keys(sq[part]).map((step) => step.toSorted()));
    }
    expect(sq.steps.length).toBeGreaterThanOrEqual(5);
    expect(sq.steps.length).toBeLessThanOrEqual(8);
    expect(sq.needs.length).toBeGreaterThan(0);
    expect(sq.fails.length).toBeGreaterThan(0);
  });

  it("takes every button's name from the app, without a leftover placeholder", () => {
    for (const lang of ["sq", "en"] as const) for (const slug of SLUGS) {
      const { needs, steps, fails } = findArticle(lang, slug)!;
      for (const key of keys([...needs, ...steps, ...fails]).flat()) {
        expect(translate(lang, key as MessageKey), `${slug}: ${key}`).toBeTruthy();
        expect(screenName(lang, key), `${slug}: ${key}`).not.toMatch(/[{}]/);
      }
    }
  });

  it("marks the names of the screen and drops a count", () => {
    expect(parts("sq", "Shtypni {approve.safeOfAll}.")).toEqual([
      { text: "Shtypni ", name: false }, { text: "Mirato të gjitha të sigurtat", name: true }, { text: ".", name: false },
    ]);
  });

  it("finds a guide without ë and ç, and only with every word", () => {
    const text = searchText("sq", findArticle("sq", "banka")!);
    expect(matches(text, "PAGESE fature")).toBe(true);
    expect(matches(text, "  ")).toBe(true);
    expect(matches(text, "pagese xyz")).toBe(false);
  });

  it("knows no other guide", () => {
    expect(findArticle("sq", "nuk-ekziston")).toBeNull();
    expect(findArticle("sq", "toString")).toBeNull();
  });
});

describe("the help link of the app", () => {
  it("opens the guide of the page, or the index", () => {
    for (const [section, slug] of Object.entries(PAGE_HELP)) {
      expect(SECTIONS).toHaveProperty(section);
      expect(SLUGS).toContain(slug);
      expect(helpHref(section as Section)).toBe(`/ndihme/${slug}`);
    }
    expect(helpHref("settings")).toBe("/ndihme");
    expect(helpHref(null)).toBe("/ndihme");
  });
});
