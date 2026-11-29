import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../shell/i18n";
import { DraftForm } from "./draft-form";
import type { FormData } from "./plain-draft";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The form gets its actions as props; the ledger module's server code isn't needed to draw it.
vi.mock("../../modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const data = (vatRegistered: boolean): FormData => ({
  companyId: "11111111-1111-4111-8111-111111111111",
  categories: [{ id: "rent", direction: "in", labelSq: "Qiraja", labelEn: "Rent", defaultVatCodeId: "v-in_18" }],
  vatCodes: ["in_18", "in_8", "in_vat_free"].map((code) => ({ id: `v-${code}`, code })),
  partners: [],
  posting: { today: "2026-11-25", openMonths: ["2026-11"], sealedMonths: [] },
  vatRegistered,
});
const render = (vatRegistered: boolean) =>
  renderToStaticMarkup(
    <I18nProvider initialLang="sq">
      <DraftForm layout="plain" mode="expense" data={data(vatRegistered)} backHref="/expenses"
        savePlainDraft={vi.fn()} postDraft={vi.fn()} />
    </I18nProvider>,
  );

it("offers cash or bank, but not \"not paid yet\" until payments are live (#155)", () => {
  const html = render(true);
  expect(html).toContain("Para në dorë");
  expect(html).toContain("Nga banka");
  expect(html).not.toContain("Ende s");
});

it("asks about VAT only when the company is VAT-registered", () => {
  expect(render(true)).toContain("A ka TVSH?");
  expect(render(false)).not.toContain("A ka TVSH?");
});

it("\"Jo\" is the real in_vat_free code, and nothing is chosen before the category", () => {
  const html = render(true);
  expect(html).toContain('value="v-in_vat_free"');
  expect(html).not.toContain('value="none"');
  expect(html).not.toMatch(/type="radio"[^>]*value="v-in_[^"]*"[^>]*checked/);
});
