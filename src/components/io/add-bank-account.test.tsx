import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";
import { AddBankAccount, BANK_ACCOUNT_ERRORS } from "./add-bank-account";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/bank/actions", () => ({ addBankAccount: vi.fn() }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const CHOICES = [
  { id: "a-2610", code: "2610", name: "Banka, ProCredit" },
  { id: "a-2620", code: "2620", name: "Banka, TEB" },
];
const draw = (node: React.ReactNode, lang: Lang = "sq") =>
  renderToStaticMarkup(<I18nProvider initialLang={lang}>{node}</I18nProvider>).replaceAll("&#x27;", "'");

describe("AddBankAccount", () => {
  it("asks for the bank name, the IBAN and the ledger account, with 2610 chosen", () => {
    const html = draw(<AddBankAccount companyId="c1" choices={CHOICES} preselected="a-2610" />);
    expect(html).toContain(sq["bankAccount.title"]);
    const name = html.match(/<input[^>]*name="bankName"[^>]*>/)?.[0] ?? "";
    expect(name).toContain('required=""');
    expect(name).toContain('maxLength="100"');
    expect(html).toMatch(/<input[^>]*name="iban"/);
    expect(html).toContain('<option value="a-2610" selected="">2610 · Banka, ProCredit</option>');
    expect(html).toContain('<option value="a-2620">2620 · Banka, TEB</option>');
    expect(html).toContain(`>${sq["bankAccount.save"]}</button>`);
  });

  it("chooses the bank posting account even when it isn't first in the list", () => {
    const html = draw(<AddBankAccount companyId="c1" choices={CHOICES} preselected="a-2620" />, "en");
    expect(html).toContain('<option value="a-2620" selected="">2620 · Banka, TEB</option>');
    expect(html).toContain('<option value="a-2610">2610 · Banka, ProCredit</option>');
    expect(html).toContain(en["bankAccount.title"]);
  });

  it("takes the first free account when the bank posting account is already used", () => {
    const html = draw(<AddBankAccount companyId="c1" choices={CHOICES.slice(1)} preselected={null} />);
    expect(html).toContain('<option value="a-2620" selected="">2620 · Banka, TEB</option>');
  });

  it("says what to do when the chart has no free asset account", () => {
    const html = draw(<AddBankAccount companyId="c1" choices={[]} preselected={null} />);
    expect(html).toContain(sq["bankAccount.noLedgerAccount"]);
    expect(html).not.toContain("<form");
  });

  it("has a message in both languages for every error code", () => {
    const sqMessages = sq as Record<string, string>;
    const enMessages = en as Record<string, string>;
    for (const key of Object.values(BANK_ACCOUNT_ERRORS)) {
      expect(sqMessages[key]).toBeTruthy();
      expect(enMessages[key]).toBeTruthy();
    }
  });
});
