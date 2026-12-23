// "Malli për shitje" on Muaji (#392): the count of what is left gives the cost of the goods sold.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";
import { needsCount, type StockMonth } from "../../modules/ledger/stock-queries";
import { I18nProvider } from "../shell/i18n";
import type { T } from "./i18n";
import { StockSection } from "./stock-count";
import { soldFrom } from "./stock-count-form";

vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/components/shell/messages", () => import("../shell/messages"));
vi.mock("@/components/shell/server", () => ({ readLang: () => "sq" }));
vi.mock("../../modules/ledger/stock-actions", () => ({ postStockCount: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/month" }));

const t = ((key: string, vars: Record<string, string> = {}) =>
  Object.entries(vars).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), (sq as Record<string, string>)[key] ?? `MISSING ${key}`)) as unknown as T;
const stock = (over: Partial<StockMonth> = {}): StockMonth => ({
  lastDay: "2026-12-31", book: BigInt(100000), sales: BigInt(90000), count: null, leftNow: BigInt(100000), laterCounted: false, ...over,
});
const render = (row: StockMonth | null, canCount = true) => renderToStaticMarkup(
  <I18nProvider initialLang="sq"><StockSection stock={row} periodId="p" canCount={canCount} t={t} /></I18nProvider>);

it("stays away from a business without goods", () => {
  expect(render(null)).toBe("");
  expect(render(stock({ book: BigInt(0), leftNow: BigInt(0) }))).toBe("");
});

it("asks what is left when goods were sold, and warns that the profit is too high until then", () => {
  const html = render(stock());
  expect(html).toContain("Duhet numëruar");
  expect(html).toContain("Sa mall ju ka mbetur më 31.12.2026?");
  expect(html).not.toContain("MISSING");
  expect(needsCount(stock())).toBe(true);
  expect(needsCount(stock({ sales: BigInt(0) }))).toBe(false);
  expect(render(stock({ sales: BigInt(0) }))).toContain("Pa shitje");
});

it("shows the cost and the margin of a counted month, with no second question", () => {
  const html = render(stock({ count: { left: BigInt(40000), sold: BigInt(60000) }, leftNow: BigInt(40000) }));
  const text = html.replace(/<[^>]+>/g, "");
  for (const part of ["1\u00A0000,00", "400,00", "600,00", "300,00", "U numërua"]) expect(text).toContain(part);
  expect(html).not.toContain("<form");
  expect(html).not.toContain("MISSING");
});

it("says when goods were posted after the count", () => {
  expect(render(stock({ count: { left: BigInt(40000), sold: BigInt(60000) }, leftNow: BigInt(47000) }))).toContain("pas numërimit");
});

it("gives no form to the CEO, in a sealed month, or under a later count", () => {
  expect(render(stock(), false)).not.toContain("<form");
  expect(render(stock({ laterCounted: true }))).not.toContain("<form");
});

it("computes what was sold in cents, and refuses more than the books have", () => {
  expect(soldFrom("1000.00", "400.00")).toBe(BigInt(60000));
  expect(soldFrom("1000.00", "0.00")).toBe(BigInt(100000));
  expect(soldFrom("1000.00", "1000.01")).toBe("more");
  expect(soldFrom("1000.00", null)).toBeNull();
});
