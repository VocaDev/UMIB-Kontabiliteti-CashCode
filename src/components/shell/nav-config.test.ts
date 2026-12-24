import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { MENUS, MODES, SECTIONS, isSection, menuBadge, menuNode, menuPages, sectionFromPath, submenuOf, type MenuItem, type Mode } from "./nav-config";

// A menu as text, one line per group: "Title: Main item > page, page; Main item".
const outline = (mode: Mode, messages: Record<string, string>) =>
  MENUS[mode].map((group) => {
    const items = group.items.map((item) => {
      const node = menuNode(item);
      const sub = node.sub.map((page) => messages[SECTIONS[page].label]).join(", ");
      return sub ? `${messages[node.label]} > ${sub}` : messages[node.label];
    });
    return `${group.title === "client" ? "client" : messages[group.title]}: ${items.join("; ")}`;
  });

const item = (mode: Mode, href: string) => {
  const found = MENUS[mode].flatMap((group) => group.items).find((entry: MenuItem) => menuNode(entry).href === href);
  if (!found) throw new Error(`no menu item ${href} in ${mode}`);
  return menuNode(found);
};

describe("the menus (#87)", () => {
  it("puts the own-business pages under their main items", () => {
    expect(outline("business", sq)).toEqual([
      "client: Përmbledhja; Dokumentet > Arka ditore (raporti Z); Shitjet; Shpenzimet > Pagat, Pajisjet; Banka; " +
        "Muaji > TVSH: raste të veçanta, Afatet, Viti; Raportet; Import dhe eksport; Ndihmë nga kontabilisti; " +
        "Regjistrimet > Plani kontabël, Kartela e llogarisë, Historia e ndryshimeve, Verifikimi i librave",
    ]);
  });

  it("puts a client's pages under their main items in freelance mode", () => {
    expect(outline("firm", sq)).toEqual([
      "Zyra: Klientët; Për miratim; Dokumentet e reja",
      "client: Puna e sotme; Regjistrimet > Plani kontabël, Kartela e llogarisë, Historia e ndryshimeve, Verifikimi i librave; Faturat > Partnerët; " +
        "Banka > Banka dhe arka, Pajtimi bankar; TVSH dhe periudhat > TVSH dhe librat, TVSH: raste të veçanta, Periudhat, Viti; Raportet; Import dhe eksport",
    ]);
  });

  it("has the same menus in English", () => {
    expect(outline("business", en)[0]).toBe(
      "client: Summary; Documents > Daily till (Z report); Sales; Expenses > Salaries, Equipment; Bank; " +
        "The month > VAT: special cases, Deadlines, Year end; Reports; Import and export; Help from an accountant; " +
        "Journal entries > Chart of accounts, Account card, Audit trail, Books verification",
    );
    expect(outline("firm", en)[1]).toBe(
      "client: Today's work; Journal entries > Chart of accounts, Account card, Audit trail, Books verification; Invoices > Partners; " +
        "Bank > Bank and cash, Bank reconciliation; VAT and periods > VAT and books, VAT: special cases, Periods, Year end; Reports; Import and export",
    );
  });

  it("leaves the CEO and platform admin menus flat, as they were", () => {
    expect(MENUS.owner).toEqual([{ title: "client", items: ["summary", "invoices", "reports", "send-documents", "verification"] }]);
    expect(MENUS.admin).toEqual([{ title: "nav.group.platform", items: ["users", "companies", "background-jobs", "ai-usage"] }]);
  });

  it("names every main item, page and chevron in both languages", () => {
    for (const messages of [sq, en] as Record<string, string>[]) {
      for (const mode of MODES) expect(outline(mode, messages).join(" ")).not.toMatch(/undefined|^\s*$/);
      expect(messages["nav.submenu"]).toContain("{page}");
      expect(messages["nav.badge.today"]).not.toBe("");
    }
  });
});

describe("menuPages", () => {
  it("lists every page once, with the pages inside submenus", () => {
    expect(menuPages("firm")).toEqual([
      "clients",
      "approve",
      "documents",
      "today",
      "journal",
      "chart-of-accounts",
      "account-card",
      "audit-trail",
      "verification",
      "invoices",
      "partners",
      "bank",
      "reconciliation",
      "vat",
      "vat-special-cases",
      "periods",
      "year-end",
      "reports",
      "import-export",
      "settings",
    ]);
    for (const mode of MODES) {
      const pages = menuPages(mode);
      expect(new Set(pages).size).toBe(pages.length);
      expect(pages.every(isSection)).toBe(true);
    }
  });

  it("still reaches every page the flat menus had", () => {
    // The menus before the submenus, from #53 and #79.
    const before: Record<Mode, string[]> = {
      firm: "clients approve documents today journal invoices partners bank reconciliation vat reports chart-of-accounts periods import-export audit-trail verification".split(" "),
      business: "business-summary business-documents sales expenses business-bank month business-reports accountant journal chart-of-accounts verification".split(" "),
      owner: "summary invoices reports send-documents verification".split(" "),
      admin: "users companies background-jobs ai-usage".split(" "),
    };
    for (const mode of MODES) expect(menuPages(mode)).toEqual(expect.arrayContaining(before[mode]));
  });

  it("adds the owner's jobs from the prototype to own business", () => {
    expect(menuPages("business")).toEqual(
      expect.arrayContaining(["daily-till", "salaries", "equipment", "vat-special-cases", "deadlines", "year-end"]),
    );
  });
});

describe("submenuOf", () => {
  it("opens the submenu of the main page and of each page below it", () => {
    expect(submenuOf("firm", "journal")).toBe("journal");
    expect(submenuOf("firm", "audit-trail")).toBe("journal");
    expect(submenuOf("firm", "partners")).toBe("invoices");
    expect(submenuOf("business", "year-end")).toBe("month");
    expect(submenuOf("business", "verification")).toBe("journal");
  });

  it("names a heading's submenu after its first page", () => {
    expect(item("firm", "bank").page).toBeNull();
    expect(submenuOf("firm", "bank")).toBe("bank");
    expect(submenuOf("firm", "reconciliation")).toBe("bank");
    expect(submenuOf("firm", "vat-special-cases")).toBe("vat");
    expect(submenuOf("firm", "periods")).toBe("vat");
    expect(submenuOf("firm", "year-end")).toBe("vat");
  });

  it("opens nothing on a page without a submenu, or in another mode's menu", () => {
    expect(submenuOf("firm", "reports")).toBeNull();
    expect(submenuOf("firm", "business-bank")).toBeNull();
    expect(submenuOf("owner", "verification")).toBeNull();
    expect(submenuOf("business", "settings")).toBeNull();
    expect(submenuOf("firm", null)).toBeNull();
  });

  it("goes by the first part of the URL, never by a piece of text", () => {
    expect(submenuOf("business", sectionFromPath("/month"))).toBe("month");
    expect(sectionFromPath("/sales/PAR_014")).toBe("sales");
    expect(sectionFromPath("/opening-balances")).toBe("month");
    expect(sectionFromPath("/monthly")).toBeNull();
    expect(sectionFromPath("/journal-entries")).toBeNull();
    expect(sectionFromPath("/")).toBeNull();
  });
});

describe("menuBadge", () => {
  const journal = item("firm", "journal");

  it("adds the badges of the hidden pages to the main item's own", () => {
    const badges = { journal: 1, "chart-of-accounts": 2, "audit-trail": 1, verification: 2 };
    expect(menuBadge(journal, badges, false)).toBe(6);
    expect(menuBadge(journal, { "chart-of-accounts": 2, verification: 2 }, false)).toBe(4);
  });

  it("shows only the main item's own badge while the submenu is open", () => {
    expect(menuBadge(journal, { journal: 1, "chart-of-accounts": 2 }, true)).toBe(1);
    expect(menuBadge(journal, { "chart-of-accounts": 2 }, true)).toBeNull();
  });

  it("counts the first page of a heading once", () => {
    const bank = item("firm", "bank");
    expect(menuBadge(bank, { bank: 3, reconciliation: 5 }, false)).toBe(8);
    expect(menuBadge(bank, { bank: 3, reconciliation: 5 }, true)).toBeNull();
  });

  it("lets a deadline that is today win over a count", () => {
    expect(menuBadge(item("firm", "vat"), { vat: "today", periods: 2 }, false)).toBe("today");
  });

  it("shows nothing when no page has a badge", () => {
    expect(menuBadge(journal, {}, false)).toBeNull();
    expect(menuBadge(item("firm", "reports"), { journal: 4 }, false)).toBeNull();
  });

  it("shows a heading the badges of its pages, and \"today\" before a count", () => {
    expect(menuBadge(item("firm", "bank"), { clients: 3, reconciliation: 5 }, false)).toBe(5);
    expect(menuBadge(item("firm", "vat"), { vat: "today", periods: 2 }, false)).toBe("today");
    expect(menuBadge(item("business", "business-documents"), { "daily-till": 2 }, false)).toBe(2);
  });
});

// The pages of the menus are folders of src/app/(app): a menu item can't lead to a page nobody built (#357).
it("has a page for every address in the menus", () => {
  const missing = Object.keys(SECTIONS).filter((page) => !existsSync(new URL(`../../app/(app)/${page}/page.tsx`, import.meta.url)));
  expect(missing).toEqual([]);
});
