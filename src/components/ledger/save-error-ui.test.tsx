import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../shell/i18n";
import { SaveError } from "./save-error";

vi.mock("../../lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/messages/sq.json", async () => ({
  default: (await import("../../messages/sq.json")).default,
}));
vi.mock("@/messages/en.json", async () => ({
  default: (await import("../../messages/en.json")).default,
}));

it.each([
  [
    "sq",
    "Sesioni juaj ka përfunduar. Të dhënat e shkruara mbeten në këtë faqe.",
    "Kyçu në Kontix",
  ],
  [
    "en",
    "Your session has ended. Your entries are still on this page.",
    "Sign in to Kontix",
  ],
] as const)(
  "shows session expiry and sign-in in %s",
  (lang, message, signIn) => {
    const html = renderToStaticMarkup(
      <I18nProvider initialLang={lang}>
        <SaveError code="signedOut" />
      </I18nProvider>,
    );
    expect(html).toContain(message);
    expect(html).toContain(
      `href="/kycu" target="_blank" rel="noopener noreferrer">${signIn}</a>`,
    );
  },
);
