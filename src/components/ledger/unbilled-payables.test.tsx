import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../shell/i18n";
import { formatMoney } from "../ui";
import { UnbilledPayables, unbilledErrorKey } from "./unbilled-payables";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The list gets its action as a prop; the ledger module's server code isn't needed to draw it.
vi.mock("../../modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const rows = [
  { partnerId: "p1", partnerName: "Mulliri Drini", amount: "1234.50" },
  { partnerId: null, partnerName: null, amount: "70.00" },
];
// The thousands are grouped as everywhere else in the app (formatMoney).
const big = `${formatMoney("1234.50")} € nuk ka faturë të hapur`;
const posting = { today: "2026-12-08", openMonths: ["2026-12"], sealedMonths: [] };
const draw = (canPay: boolean, lang: "sq" | "en" = "sq") => renderToStaticMarkup(
  <I18nProvider initialLang={lang}>
    <UnbilledPayables companyId="company" rows={rows} posting={posting} canPay={canPay} pay={vi.fn()} />
  </I18nProvider>,
);

it("says how much of each supplier's debt has no open invoice, \"Pa furnitor\" included (#214)", () => {
  const html = draw(true);
  expect(html).toContain("Mulliri Drini");
  expect(html).toContain(big);
  expect(html).toContain("Pa furnitor");
  expect(html).toContain("70,00 € nuk ka faturë të hapur");
  expect(html.match(/>Paguaj</g)).toHaveLength(2);
  expect(draw(true, "en")).toContain("No supplier");
});

it("shows Paguaj only to those who may pay: the owner reads the amounts", () => {
  const html = draw(false);
  expect(html).toContain(big);
  expect(html).not.toContain("Paguaj");
});

it("explains notOpen as an amount that changed, and the other refusals as for a bill", () => {
  expect(unbilledErrorKey("notOpen")).toBe("business.unbilled.error.notOpen");
  expect(unbilledErrorKey("KX004")).toBe("business.bills.error.KX004");
  expect(unbilledErrorKey("KX010")).toBe("business.bills.error.KX010");
  expect(unbilledErrorKey("KX006")).toBe("ledger.error.KX006");
});
