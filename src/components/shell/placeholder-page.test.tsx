import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "./i18n";
import { PlaceholderPage } from "./placeholder-page";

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
  ["sq", "Kjo faqe nuk është e disponueshme për rolin tuaj."],
  ["en", "This page is unavailable for your role."],
] as const)("shows unavailable copy in %s", (lang, message) => {
  const html = renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <PlaceholderPage titleKey="clientSetup.emptyTitle" />
    </I18nProvider>,
  );
  expect(html).toContain(message);
  const available = renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <PlaceholderPage titleKey="clientSetup.emptyTitle" restricted={false} />
    </I18nProvider>,
  );
  expect(available).not.toContain(message);
});
