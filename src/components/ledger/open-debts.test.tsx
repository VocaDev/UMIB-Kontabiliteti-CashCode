import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "../shell/i18n";
import { CustomerDebts, PayrollDebts } from "./open-debts";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const posting = { today: "2026-12-21", openMonths: ["2026-12"], sealedMonths: [] };

it("offers Arkëto on a debt from before Kontix and Paguaj on the wage tax, only to those who may book it (#219)", () => {
  const draw = (canPay: boolean) => renderToStaticMarkup(<I18nProvider initialLang="sq">
    <CustomerDebts companyId="c" posting={posting} canPay={canPay} collect={vi.fn()}
      rows={[{ key: "o", label: "Gjendje nga para Kontix-it", amount: "400.00", dueDate: null, target: null }]} />
    <PayrollDebts companyId="c" posting={posting} canPay={canPay} pay={vi.fn()}
      rows={[{ key: "t", label: "Tatimi në paga, nëntor 2026", amount: "47.00", dueDate: "2026-12-15", target: "wage_tax" }]} />
  </I18nProvider>);
  const html = draw(true);
  expect(html.match(/>Arkëto</g)).toHaveLength(1);
  expect(html.match(/>Paguaj</g)).toHaveLength(1);
  for (const text of ["Gjendje nga para Kontix-it", "400,00 €", "47,00 €", "afati 15.12.2026"]) expect(html).toContain(text);
  expect(draw(false)).not.toMatch(/Arkëto|Paguaj/);
});
