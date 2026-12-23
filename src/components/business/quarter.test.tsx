// The quarter of a small business on Muaji (#392).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";
import type { SmallQuarter } from "../../modules/quarter/queries";
import { I18nProvider } from "../shell/i18n";
import type { T } from "./i18n";
import { QuarterTax } from "./quarter";

vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));
vi.mock("@/components/shell/messages", () => import("../shell/messages"));
vi.mock("@/components/shell/server", () => ({ readLang: () => "sq" }));
vi.mock("../../modules/quarter/actions", () => ({ declareQuarter: vi.fn() }));
vi.mock("../../modules/invoices/payment", () => ({ todayInKosovo: () => "2026-10-05" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/month" }));

const c = BigInt;
const t = ((key: string, vars: Record<string, string | number> = {}) =>
  Object.entries(vars).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), (sq as Record<string, string>)[key] ?? `MISSING ${key}`)) as unknown as T;
const data = (over: Partial<SmallQuarter> = {}): SmallQuarter => ({
  year: 2026, quarter: 3, first: "2026-07-01", last: "2026-09-30", dueDate: "2026-10-15", legalForm: "company",
  income: { products: c(500000), services: c(200000), other: c(0), debts: c(0) }, limit: c(3000000), yearIncome: c(700000), declared: null,
  rates: { trade: c(300), services: c(900), rent: c(1000), rentDeduction: c(1000), minimum: c(3750), pensionDivisor: c(3), pensionMinimum: c(3000), minimumWage: c(50000) },
  ...over,
});
const render = (over: Partial<SmallQuarter> = {}, canDeclare = true, today = "2026-10-05") => {
  const html = renderToStaticMarkup(<I18nProvider initialLang="sq"><QuarterTax data={data(over)} companyId="c" canDeclare={canDeclare} today={today} t={t} /></I18nProvider>);
  expect(html).not.toContain("MISSING");
  return html;
};
const plain = (html: string) => html.replace(/<[^>]+>/g, " ");

it("a company: 5 000 of trade and 2 000 of services give 330,00, with form QS", () => {
  const html = render();
  expect(html).toContain("formulari QS");
  expect(plain(html)).toContain("330,00 €");
  expect(html).toContain("Tregti, transport ose bujqësi: 3%");
  expect(html).toContain("15.10.2026");
  expect(html).not.toContain("Kontributi pensional i pronarit");
});

it("an individual business also sees the pension, and no answer for rent", () => {
  const html = render({ legalForm: "individual" });
  expect(html).toContain("formulari IS");
  expect(plain(html)).toMatch(/Kontributi pensional i pronarit\s+150,00 €/);
  expect(plain(html)).toContain("480,00 €");
  expect(html).not.toContain("Qira që merrni");
});

it("asks what an unknown income is before anything is computed", () => {
  const html = render({ income: { products: c(0), services: c(0), other: c(0), debts: c(30000) } });
  expect(html).toContain("Borxhe të arkëtuara pa faturë");
  expect(html).toContain("Zgjidhni çfarë është secila e ardhur.");
  expect(html).not.toContain("<dl");
});

it("doesn't declare a quarter that isn't over, and gives the CEO no button", () => {
  expect(render({}, true, "2026-09-30")).toContain("Tremujori mbaron më 30.09.2026");
  expect(render({}, false)).not.toContain("Regjistro si të deklaruar");
});

it("says that the form is filed without income too, and warns over the limit", () => {
  expect(render({ income: { products: c(0), services: c(0), other: c(0), debts: c(0) } })).toContain("formulari dorëzohet gjithsesi");
  expect(render({ yearIncome: c(3000001) })).toContain("mbi kufirin");
});

it("shows a declared quarter, and says when its income changed", () => {
  const declared = { year: 2026, quarter: 3, legalForm: "company" as const, received: c(700000), trade: c(500000), services: c(200000), rent: c(0), tax: c(33000), pension: c(0), entryId: "e" };
  const html = render({ declared });
  expect(html).toContain("Deklaruar");
  expect(html).not.toContain("<form");
  expect(html).not.toContain("tani janë");
  expect(render({ declared: { ...declared, received: c(600000) } })).toContain("Stornoni deklarimin");
  // Nothing was posted, so it is simply declared again.
  expect(render({ declared: { ...declared, received: c(0), trade: c(0), services: c(0), tax: c(0), entryId: null } })).toContain("<form");
});
