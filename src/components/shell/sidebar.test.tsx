import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "./i18n";
import type { Lang } from "./messages";
import type { Client } from "./client";
import type { Badges, Mode } from "./nav-config";
import { Sidebar } from "./sidebar";

// The sidebar reads the page from the URL. Outside Next.js the test sets it here.
const url = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => url.pathname, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

// The HTML the server sends: the pinned sidebar, before any click. The rail's flyout, the
// chevron's clicks and the phone drawer need a browser and are checked there (see the PR).
const client: Client = { id: "c1", name: "Arberia Tech SH.P.K.", short: "Arberia Tech", nui: "811234567", color: "#1f3a70" };
const badges: Badges = { clients: 3, approve: 12, reconciliation: 5, vat: "today" };

function render(mode: Mode, pathname: string, lang: Lang = "sq", opened: Client | null = client, counts = badges) {
  url.pathname = pathname;
  return renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <Sidebar badges={mode === "firm" ? counts : {}} user={{ name: "Test User", initials: "TU", role: "people.role.admin" }} mode={mode} client={opened} open={false} onNavigate={() => {}} />
    </I18nProvider>,
  );
}

// The menu's links in order: where each goes, its text with the badge after "|", and how it is marked.
const links = (html: string) =>
  [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, attrs]) => attrs.includes("shell-link"))
    .map(([, attrs, inner]) => ({
      href: /href="([^"]*)"/.exec(attrs)?.[1],
      text: inner
        .replace(/<svg[\s\S]*?<\/svg>/g, "")
        .replace(/<[^>]+>/g, "|")
        .replace(/^\|+|\|+$/g, "")
        .replace(/\|+/g, "|"),
      current: attrs.includes('aria-current="page"'),
      within: attrs.includes("shell-link-within"),
    }));

// The chevron buttons: the submenu each one controls, and whether it is open.
const chevrons = (html: string) =>
  Object.fromEntries([...html.matchAll(/<button\b[^>]*class="shell-fold"[^>]*>/g)].map(([tag]) => [/aria-controls="shell-sub-([^"]*)"/.exec(tag)?.[1], tag.includes('aria-expanded="true"')]));

const hiddenSubmenus = (html: string) => [...html.matchAll(/<ul\b[^>]*id="shell-sub-([^"]*)"[^>]*>/g)].filter(([tag]) => /\shidden=""/.test(tag)).map(([, id]) => id);

describe("Sidebar", () => {
  it("shows the signed-in person, and says when no client is open (#357)", () => {
    expect(render("firm", "/clients")).toContain("Klienti i hapur: Arberia Tech");
    const html = render("firm", "/clients", "sq", null);
    expect(html).toContain("Asnjë klient i hapur");
    expect(html).not.toContain("shell-dot");
    expect(html).toContain("Test User");
  });

  it("shows only the main items on a page without a submenu", () => {
    const html = render("firm", "/clients");
    expect(chevrons(html)).toEqual({ journal: false, invoices: false, bank: false, vat: false });
    expect(hiddenSubmenus(html)).toEqual(["journal", "invoices", "bank", "vat"]);
    expect(links(html).find((link) => link.current)?.href).toBe("/clients");
  });

  it("opens the submenu of the page's main item, and no other", () => {
    for (const [pathname, open] of [
      ["/journal", "journal"],
      ["/audit-trail", "journal"],
      ["/partners", "invoices"],
      ["/bank", "bank"],
      ["/periods", "vat"],
    ]) {
      const html = render("firm", pathname);
      expect(Object.entries(chevrons(html)).filter(([, isOpen]) => isOpen)).toEqual([[open, true]]);
      expect(hiddenSubmenus(html)).not.toContain(open);
    }
  });

  it("marks the open page, and its main item as the place it is in", () => {
    const menu = links(render("business", "/deadlines"));
    expect(menu.filter((link) => link.current).map((link) => link.text)).toEqual(["Afatet"]);
    expect(menu.filter((link) => link.within).map((link) => link.text)).toEqual(["Muaji"]);
  });

  it("marks a main item that is a page as the open page", () => {
    const menu = links(render("business", "/month"));
    expect(menu.filter((link) => link.current).map((link) => link.text)).toEqual(["Muaji"]);
    expect(menu.some((link) => link.within)).toBe(false);
  });

  it("never marks a heading as the open page: its first page is", () => {
    const menu = links(render("firm", "/bank"));
    expect(menu.filter((link) => link.href === "/bank").map((link) => [link.text, link.current, link.within])).toEqual([
      ["Banka", false, true],
      ["Banka dhe arka", true, false],
    ]);
  });

  it("marks the main item on a page below it in the URL", () => {
    expect(links(render("business", "/sales/PAR_014")).filter((link) => link.current).map((link) => link.href)).toEqual(["/sales"]);
  });

  it("gives every chevron a name, a state and the submenu it controls, beside its link and not inside it", () => {
    const html = render("firm", "/journal");
    expect(html).toContain('<button type="button" class="shell-fold" aria-expanded="true" aria-controls="shell-sub-journal" aria-label="Nënmenyja: Regjistrimet">');
    expect(html).toContain('<button type="button" class="shell-fold" aria-expanded="false" aria-controls="shell-sub-bank" aria-label="Nënmenyja: Banka">');
    expect(html).toMatch(/<ul id="shell-sub-journal" class="shell-sub ?" aria-label="Regjistrimet">/);
    expect(html).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<button/);
    expect(render("firm", "/journal", "en")).toContain('aria-label="Submenu: Journal entries"');
  });

  it("adds the badges of a folded submenu to its main item, and gives them back when it opens", () => {
    const folded = links(render("firm", "/clients"));
    expect(folded.filter((link) => link.href === "/bank").map((link) => link.text)).toEqual(["Banka|5", "Banka dhe arka"]);
    expect(folded.find((link) => link.href === "/vat")?.text).toBe("TVSH dhe periudhat|sot");

    const open = links(render("firm", "/reconciliation"));
    expect(open.filter((link) => link.href === "/bank").map((link) => link.text)).toEqual(["Banka", "Banka dhe arka"]);
    expect(open.find((link) => link.href === "/reconciliation")?.text).toBe("Pajtimi bankar|5");
  });

  it("shows no badge for a count of zero", () => {
    const html = render("firm", "/reconciliation", "sq", client, { clients: 1, approve: 0, documents: 0, reconciliation: 0 });
    expect(links(html).find((link) => link.href === "/reconciliation")?.text).toBe("Pajtimi bankar");
    expect(html.match(/shell-badge/g)).toHaveLength(1);
  });

  it("keeps every page of the menu in the HTML, so none is lost when a submenu is folded", () => {
    expect(links(render("business", "/business-summary")).map((link) => link.href)).toEqual(
      "/business-summary /business-documents /daily-till /sales /expenses /salaries /equipment /business-bank /month /vat-special-cases /deadlines /year-end /business-reports /import-export /accountant /journal /chart-of-accounts /account-card /audit-trail /verification".split(
        " ",
      ),
    );
  });

  it("leaves the CEO and platform admin menus without submenus", () => {
    const owner = render("owner", "/summary");
    expect(links(owner).map((link) => link.text)).toEqual(["Përmbledhja", "Faturat", "Raportet", "Dërgo dokumente", "Verifikimi i librave"]);
    expect(owner).not.toMatch(/shell-fold|shell-sub|shell-branch/);

    const admin = render("admin", "/users", "en");
    expect(links(admin).map((link) => link.text)).toEqual(["Users", "Companies", "Background jobs", "AI usage"]);
    expect(admin).not.toMatch(/shell-fold|shell-sub|shell-branch/);
  });
});
