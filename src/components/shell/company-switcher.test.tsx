import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Client } from "./client";
import { ClientSwitcher } from "./client-switcher";
import { moveInList } from "./company-switcher";
import { I18nProvider } from "./i18n";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

describe("moveInList", () => {
  it("moves one step with the arrows and stops at the ends", () => {
    expect(moveInList("ArrowDown", 0, 3)).toBe(1);
    expect(moveInList("ArrowDown", 2, 3)).toBe(2);
    expect(moveInList("ArrowUp", 1, 3)).toBe(0);
    expect(moveInList("ArrowUp", 0, 3)).toBe(0);
  });

  it("jumps to the first and last company with Home and End", () => {
    expect(moveInList("Home", 2, 3)).toBe(0);
    expect(moveInList("End", 0, 3)).toBe(2);
  });

  it("leaves other keys to the browser", () => {
    expect(moveInList("Tab", 1, 3)).toBeNull();
    expect(moveInList("a", 1, 3)).toBeNull();
  });
});

const arberia: Client = { id: "c1", name: "Arberia Tech Sh.p.k.", short: "AT", nui: "811234567", color: "#1f3a70" };
const companies = [{ id: "c1", name: "Arberia Tech Sh.p.k." }, { id: "c2", name: "Dardania Trade" }];

function render(list: { id: string; name: string }[], readOnly = false, mode: "business" | "owner" = "business", client = arberia) {
  return renderToStaticMarkup(
    <I18nProvider initialLang="en">
      <ClientSwitcher mode={mode} client={client} firmLevel={false} readOnly={readOnly} companies={list} onChange={() => {}} />
    </I18nProvider>,
  );
}

describe("company switcher in the top bar", () => {
  it.each(["business", "owner"] as const)("opens the list of companies for anyone with two or more (%s)", (mode) => {
    const html = render(companies, false, mode);
    expect(html).not.toContain("<select");
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("shell-chevron");
    expect(html).toContain("811234567");
  });

  it("keeps the view-only tag inside the button, so screen readers hear it too", () => {
    const button = /<button[^>]*aria-haspopup="listbox"[^>]*>([\s\S]*?)<\/button>/.exec(render(companies, true));
    expect(button?.[0]).not.toContain("aria-label=");
    expect(button?.[1]).toContain("Arberia Tech Sh.p.k.");
    expect(button?.[1]).toContain("View only");
  });

  it.each(["business", "owner"] as const)("shows only the name of a single company (%s)", (mode) => {
    const html = render([companies[0]], false, mode);
    expect(html).not.toMatch(/aria-haspopup|shell-chevron|811234567/);
    expect(html).toContain("Arberia Tech Sh.p.k.");
    expect(html.includes("View only")).toBe(mode === "owner");
  });

  it("shows company unavailable with no picker when CEO mode has no company", () => {
    const html = render([], false, "owner", { id: "", name: "", short: "", nui: "", color: "" });
    expect(html).toContain("Company unavailable");
    expect(html).not.toMatch(/<button|shell-dot|811234567/);
  });
});

describe("ClientSwitcher in freelance mode", () => {
  const firm = (clients: Client[], open: Client | null) => renderToStaticMarkup(
    <I18nProvider initialLang="en">
      <ClientSwitcher mode="firm" client={open} firmLevel readOnly={false} clients={clients} onChange={() => {}} />
    </I18nProvider>,
  );

  it("names the user's own clients and counts them on the office pages (#271 review)", () => {
    const html = firm([arberia], arberia);
    expect(html).toContain("My clients");
    expect(html).toContain("Clients: 1");
  });

  it("counts zero and opens no list while there is no client (#357)", () => {
    const html = firm([], null);
    expect(html).toContain("Clients: 0");
    expect(html).not.toContain("<button");
  });
});
