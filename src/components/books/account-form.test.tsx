import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";
import { AccountForm, accountErrorKey } from "./account-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const COMPANY = "11111111-1111-4111-8111-111111111111";
const render = (lang: Lang = "sq") => renderToStaticMarkup(
  <I18nProvider initialLang={lang}><AccountForm companyId={COMPANY} addAccount={vi.fn()} /></I18nProvider>);

describe("AccountForm", () => {
  it("asks for the code, the type (the five), the Albanian name and an optional English name", () => {
    const html = render();
    for (const name of ["code", "nameSq", "nameEn", "type"]) expect(html).toContain(`name="${name}"`);
    for (const type of ["asset", "liability", "equity", "revenue", "expense"]) expect(html).toContain(`value="${type}"`);
    expect(html).toContain(sq["ledger.account.nameEnHint"]);
    expect(html).toContain(">Shto llogarinë</button>");
    expect(render("en")).toContain(en["ledger.account.add"]);
  });

  it("has a message for every code addAccount returns, in both languages", () => {
    const texts = [sq, en] as Record<string, string>[];
    for (const code of ["codeTaken", "KX006", "signedOut", "invalid", "failed"] as const) {
      for (const messages of texts) expect(messages[accountErrorKey(code)]).toBeTruthy();
    }
  });
});
