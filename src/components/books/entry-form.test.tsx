import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";
import { EntryForm } from "./entry-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
// draft-form (for the date texts) imports the ledger module; only its message keys are needed to draw.
vi.mock("../../modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const COMPANY = "11111111-1111-4111-8111-111111111111";
const actions = { saveDraft: vi.fn(), postDraft: vi.fn(), rejectDraft: vi.fn() };
const accounts = [{ id: "acc-bank", label: "1020 Banka" }, { id: "acc-sales", label: "7000 Shitjet" }];

const entryForm = (over: { lang?: Lang; today?: string; sealed?: string[] } = {}) => renderToStaticMarkup(
  <I18nProvider initialLang={over.lang ?? "sq"}>
    <EntryForm companyId={COMPANY} accounts={accounts} today={over.today ?? "2026-12-07"} openMonths={["2026-11", "2026-12"]}
      sealedMonths={over.sealed ?? ["2026-10"]} actions={actions} />
  </I18nProvider>);

describe("EntryForm", () => {
  it("draws the date (today), the description, two lines with the accounts, and the totals at zero", () => {
    const html = entryForm();
    expect(html).toContain('value="07.12.2026"');
    expect(html).toContain(sq["ledger.form.description"]);
    expect(html.match(/<select/g)).toHaveLength(2);
    expect(html).toContain(">1020 Banka</option>");
    expect(html).toContain(">7000 Shitjet</option>");
    expect(html).toContain(sq["ledger.form.totalDebit"]);
    expect(html).toContain(sq["ledger.form.keys"]);
    // Two lines can't be removed: an entry has at least two.
    expect(html).not.toContain(sq["ledger.form.removeLine"].replace(" {n}", ""));
  });

  it("can post when today's month is open", () => {
    const html = entryForm();
    // disabled="" is the attribute; the class list has Tailwind's "disabled:" styles either way.
    expect(html).toMatch(/<button type="submit"(?![^>]*disabled="")[^>]*>Posto regjistrimin<\/button>/);
  });

  it("can't post when today falls in a sealed month, and says why", () => {
    const html = entryForm({ today: "2026-10-15", sealed: ["2026-10"] });
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>Posto regjistrimin<\/button>/);
    expect(html).toContain(sq["ledger.form.dateFirst"]);
  });

  it("is in English too", () => {
    const html = entryForm({ lang: "en" });
    expect(html).toContain(en["ledger.form.post"]);
    expect(html).toContain(en["ledger.form.accountPick"]);
  });
});
