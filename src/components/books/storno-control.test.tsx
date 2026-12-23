import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";
import { StornoControl, StornoRefs, type StornoEntry } from "./storno-control";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The control calls the server action and builds message keys; neither is needed to draw the states.
vi.mock("../../modules/ledger", () => ({ reverseEntry: vi.fn(), errorMessageKey: (code: string) => `ledger.error.${code}` }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const entry = (over: Partial<StornoEntry> = {}): StornoEntry => ({
  id: "e1", entryNo: "RK-2026-0001", source: "manual", reversedBy: null, reversalOf: null, ...over,
});
const render = (e: StornoEntry, role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq") =>
  renderToStaticMarkup(<I18nProvider initialLang={lang}><StornoRefs entry={e} /><StornoControl entry={e} role={role} today="2026-11-24" /></I18nProvider>);

describe("StornoControl", () => {
  it("shows the Storno button and a dialog with a date (today) and a required reason", () => {
    for (const role of ["admin", "accountant"] as const) {
      const html = render(entry(), role);
      expect(html).toContain(">Storno</button>");
      expect(html).toContain("Stornoni regjistrimin RK-2026-0001");
      const inputs = html.match(/<input[^>]*>/g) ?? [];
      expect(inputs.find((i) => i.includes('name="date"'))).toMatch(/type="date"[^>]*value="2026-11-24"|value="2026-11-24"/);
      expect(inputs.find((i) => i.includes('name="reason"'))).toContain('required=""');
    }
  });

  it("disables the button for the owner role and says why, with no dialog", () => {
    const html = render(entry(), "owner");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Storno<\/button>/);
    expect(html).toContain(sq["storno.reason.role"]);
    expect(html).not.toContain("<dialog");
  });

  it("marks a reversed entry 'Stornuar' with a link to its reversal, and has no button", () => {
    const html = render(entry({ reversedBy: { id: "r1", entryNo: "RK-2026-0002", onPage: true } }));
    expect(html).toContain("Stornuar");
    expect(html).toContain('href="#entry-r1"');
    expect(html).toContain("Stornuar nga RK-2026-0002");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<dialog");
  });

  it("does not link to a reversal that is in another month, but still names it", () => {
    const html = render(entry({ reversedBy: { id: "r1", entryNo: "RK-2026-0002", onPage: false } }));
    expect(html).toContain("Stornuar nga RK-2026-0002");
    expect(html).not.toContain("<a ");
  });

  it("shows a reversal as 'Stornim i …' with a link to the original, and no button", () => {
    const html = render(entry({ source: "reversal", reversalOf: { id: "o1", entryNo: "RK-2026-0000", onPage: true } }));
    expect(html).toContain('href="#entry-o1"');
    expect(html).toContain("Stornim i RK-2026-0000");
    expect(html).not.toContain("<button");
  });

  it("speaks English too", () => {
    expect(render(entry(), "admin", "en")).toContain(">Reverse</button>");
  });
});

describe("the texts", () => {
  const codes = ["KX004", "KX005", "KX006", "KX010", "signedOut", "invalid", "failed"];
  it("have a plain message for every error the Storno can return, in both languages", () => {
    for (const messages of [sq, en] as Record<string, string>[]) {
      for (const code of codes) expect(messages[`ledger.error.${code}`]).toBeTruthy();
      expect(messages["storno.error.KX010"]).toBeTruthy();
    }
  });
  it("have the same storno keys in both languages", () => {
    const keys = (m: object) => Object.keys(m).filter((k) => k.startsWith("storno.")).sort();
    expect(keys(en)).toEqual(keys(sq));
  });
});
