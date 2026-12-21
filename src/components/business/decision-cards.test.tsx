// The three cards (#219): each open row links to where the own business settles it, and never on the CEO's page.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { OpenAmounts } from "../../modules/reports/cards-queries";
import { accountItem, monthItems, partnerItems, sumItems, vatItems, type OpenItem } from "../../modules/reports/open-items";
import { translate, type Lang } from "../shell/messages";
import { DecisionCards, trendSentence } from "./decision-cards";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/components/shell/messages", () => import("../shell/messages"));
vi.mock("@/components/shell/server", () => ({ readLang: () => "sq" }));

const c = BigInt;
const today = "2026-12-21";
const month = { year: 2026, month: 11 };
const receivables = partnerItems(
  Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, partnerId: `c${i}`, name: `Klienti ${i}`, number: `SH-${i}`, dueDate: i ? "2026-12-31" : "2026-12-01", amount: c(1000 + i) })),
  [{ accountId: "ar", partnerId: null, name: null, opening: c(40000), balance: c(40000), invoiced: c(0) }], "ar", c(46015));
const payables: OpenItem[] = [
  ...partnerItems([], [{ accountId: "ap", partnerId: "d", name: "Mulliri Drini", opening: c(0), balance: c(10620), invoiced: c(0) }], "ap", c(10620)),
  ...monthItems("wages", c(47600), [{ month, amount: c(47600), dueDate: "2026-11-30" }]),
  ...vatItems(c(5000), [{ month, amount: c(5000), dueDate: "2026-12-20" }]),
  accountItem("4610", "Kredi afatshkurtra", c(100000)),
];
const open = (over: Partial<OpenAmounts> = {}): OpenAmounts => ({
  today, receivables, payables, receivableTotal: sumItems(receivables), payableTotal: sumItems(payables), vatToPay: c(5000),
  receivableAccounts: [], payableAccounts: [], monthEnd: { receivables: c(0), payables: c(0) }, cash: c(100000), ...over,
});
const point = (m: number, income: number, expenses: number) =>
  ({ period: { id: `p${m}`, year: 2026, month: m, status: "open" as const }, income: c(income), expenses: c(expenses), profit: c(income - expenses) });
const trend = [point(10, 50000, 60000), point(11, 90000, 40000)];
const tr = (lang: Lang) => (...[key, vars]: [Parameters<typeof translate>[1], Parameters<typeof translate>[2]?]) => translate(lang, key, vars);
const draw = (act: boolean, over: Partial<OpenAmounts> = {}, lang: Lang = "sq") => renderToStaticMarkup(
  <DecisionCards open={open(over)} trend={trend} month="dhjetor 2026" reportsHref="/business-reports" act={act} lang={lang} t={tr(lang)} />)
  .replace(/[\u00A0]/g, " ");

it("links each open row of the own business to Arkëto or Paguaj, and none on the CEO's page", () => {
  const html = draw(true);
  for (const [href, name] of [["/sales#faturat", "Arkëto: Klienti 0"], ["/sales#pa-fature", "Arkëto: Gjendje nga para Kontix-it"],
    ["/expenses#pa-fature", "Paguaj: Mulliri Drini"], ["/expenses#pagat", "Paguaj: Pagat neto, nëntor 2026"], ["/month", "Paguaj: TVSH, nëntor 2026"]]) {
    expect(html).toMatch(new RegExp(`<a(?=[^>]*aria-label="${name}")(?=[^>]*href="${href}")`));
  }
  expect(html).not.toContain("Paguaj: Kredi");
  const ceo = draw(false);
  expect(ceo).not.toMatch(/Arkëto|Paguaj:|href="\/(sales|expenses|month)/);
  expect(ceo).toContain("Gjendje nga para Kontix-it");
});

it("shows the top 5 with the overdue one first and keeps the rest one click away, so the list adds up", () => {
  const html = draw(false);
  const list = html.slice(html.indexOf("Kush ju detyrohet"), html.indexOf("Çka keni për të paguar"));
  expect(list).toContain("Me vonesë: 10,00 €");
  expect(list.indexOf("Klienti 0")).toBeLessThan(list.indexOf("Gjendje nga para"));
  expect(list).toContain("Të tjerat: 2, gjithsej 20,03 €");
  expect(list).toContain("Klienti 1");
});

it("gives an estimate line by line, and says what isn't counted and what is late", () => {
  const html = draw(false);
  // 1 000,00 + 60,15 expected − 106,20 − 476,00 − 50,00.
  expect(html).toMatch(/>427<span[^>]*>,95<\/span>/);
  expect(html).toContain("Vlerësim: sa ju mbetet më 20.01.2027");
  expect(html).toContain("10,00 € nga arkëtimet janë me vonesë. Pa to ju mbeten 417,95 €.");
  expect(html).toContain("Nuk llogariten 400,00 € që ju detyrohen");
  expect(html).toContain("Nuk llogariten 1 000,00 € detyrime");
  expect(draw(false, { cash: c(0) })).toContain("Paratë nuk mjaftojnë");
});

it("says there isn't enough data instead of guessing when nothing is open", () => {
  for (const lang of ["sq", "en"] as const) {
    const html = draw(true, { receivables: [], payables: [], receivableTotal: c(0), payableTotal: c(0), vatToPay: c(0) }, lang);
    for (const key of ["cards.cash.noData", "business.owed.none", "business.owe.none"] as const) expect(html).toContain(translate(lang, key));
    expect(html).not.toMatch(/Vlerësim: sa|Estimate: what/);
  }
});

it("says in one sentence what changed, and links each month to Raportet", () => {
  expect(trendSentence(trend, tr("sq")).replace(/[\u00A0]/g, " "))
    .toBe("Në nëntor 2026 fitimi u rrit për 600,00 € kundrejt muajit tetor 2026: të ardhurat +400,00 €, shpenzimet −200,00 €.");
  expect(trendSentence([trend[1], trend[0]], tr("en"))).toContain("fell by 600,00 €");
  expect(trendSentence([trend[0]], tr("sq"))).toBe(translate("sq", "cards.trend.first"));
  expect(draw(true).match(/href="\/business-reports"/g)).toHaveLength(2);
});
