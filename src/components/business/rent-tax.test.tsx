// "Tatimi në qira" on Muaji (#392): each rent with its split, a question where nobody answered, and the WR total.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";
import type { RentRow } from "../../modules/ledger/rent-queries";
import { I18nProvider } from "../shell/i18n";
import type { T } from "./i18n";
import { RentTaxSection } from "./rent-tax";

vi.mock("@/components/shell/messages", () => import("../shell/messages"));
vi.mock("@/components/shell/server", () => ({ readLang: () => "sq" }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("../../modules/ledger/rent-actions", () => ({ answerRentTax: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/month" }));

const t = ((key: string, vars: Record<string, string> = {}) =>
  Object.entries(vars).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), (sq as Record<string, string>)[key] ?? `MISSING ${key}`)) as unknown as T;
const row = (over: Partial<RentRow>): RentRow => ({
  entryId: "e1", periodId: "p", entryNo: "R-1", date: "2026-12-03", description: "Qiraja · Prona", partnerName: "Prona",
  state: "open", base: BigInt(30000), tax: BigInt(2700), mode: "owed", ...over,
});
const render = (rows: RentRow[], canAnswer = true) => renderToStaticMarkup(
  <I18nProvider initialLang="sq"><RentTaxSection rows={rows} dueDate="2027-01-15" canAnswer={canAnswer} t={t} /></I18nProvider>);

it("shows nothing in a month without rent", () => expect(render([])).toBe(""));

it("asks about a rent nobody answered, and says who bears the tax", () => {
  const owed = render([row({})]);
  expect(owed).toContain("Pa përgjigje");
  expect(owed).toContain("ATK-së i takojnë 27,00 €");
  expect(owed).toContain("Po, regjistro 27,00 € për ATK-në");
  expect(owed).toContain("Jo, qiradhënësi është i liruar");
  expect(owed).not.toContain("Për t&#x27;u deklaruar");
  const paid = render([row({ mode: "paid", partnerName: null })]);
  expect(paid).toContain("shumën e plotë (273,00 €)");
  expect(paid).toContain("pa emër të qiradhënësit");
});

it("adds up what is held back, and asks no more about it", () => {
  const html = render([row({ state: "withheld" }), row({ entryId: "e2", state: "withheld", tax: BigInt(900), base: BigInt(10000) }), row({ entryId: "e3", state: "exempt" })]);
  expect(html).toContain("36,00 €");
  expect(html).toContain("15.01.2027");
  // An exempt landlord can still turn out not to be.
  expect(html.match(/<button/g)).toHaveLength(1);
  expect(html).not.toContain("MISSING");
});

it("the CEO, or a sealed month, gets no buttons", () => expect(render([row({})], false)).not.toContain("<button"));
