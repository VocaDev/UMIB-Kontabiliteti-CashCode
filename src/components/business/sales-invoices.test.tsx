import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SalesInvoice } from "../../modules/invoices/queries";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang } from "../shell/messages";
import { SalesInvoiceList } from "./sales-invoices";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
// The dialog calls the server action; it is not needed to draw the list.
vi.mock("../../modules/invoices", async () => ({
  ...(await import("../../modules/invoices/payment")),
  recordPayment: vi.fn(),
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias that these files use.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/ui", async () => await import("../ui"));

const cents = (value: number) => BigInt(value);
const invoice = (over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id: "i1", number: "SH-2026-0001", issueDate: "2026-11-10", dueDate: "2026-11-30", partnerId: "p1",
  partnerName: "Hotel Bjeshka", grossTotal: cents(118000), amountPaid: cents(0), amountOpen: cents(118000), ...over,
});
const invoices = [
  invoice(),
  invoice({ id: "i2", number: "SH-2026-0002", amountPaid: cents(30000), amountOpen: cents(88000) }),
  invoice({ id: "i3", number: "SH-2026-0003", amountPaid: cents(118000), amountOpen: cents(0), dueDate: null }),
];
const render = (rows: SalesInvoice[], role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq") =>
  renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <SalesInvoiceList invoices={rows} companyId="c1" role={role} today="2026-11-29"
        t={(key, vars) => translate(lang, key, vars)} />
    </I18nProvider>,
  );
// "1 180,00" is drawn with the cents in their own span; this puts the text back together.
const text = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ,/g, ",");

describe("SalesInvoiceList", () => {
  it("shows number, date, customer, total, open amount and status of each invoice", () => {
    const html = render(invoices);
    const shown = text(html);
    for (const part of ["SH-2026-0001", "10.11.2026", "Hotel Bjeshka", "afati 30.11.2026", "Gjithsej", "Pa paguar"]) {
      expect(shown).toContain(part);
    }
    expect(shown).toContain("E hapur");
    expect(shown).toContain("Paguar pjesërisht");
    expect(shown).toContain("E paguar");
    expect(html).toContain('href="/sales/p1"');
  });

  it("has 'Arkëto' on open and partly paid invoices only", () => {
    const html = render(invoices);
    expect(html.match(/>Arkëto<\/button>/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Arkëto faturën SH-2026-0001"');
    expect(html).not.toContain('aria-label="Arkëto faturën SH-2026-0003"');
  });

  it("fills the dialog with the open amount, today's date, the issue date as the earliest day, and bank or cash", () => {
    const html = render([invoices[1]]);
    const inputs = html.match(/<input[^>]*>/g) ?? [];
    expect(inputs.find((i) => i.includes('inputMode="decimal"'))).toContain('value="880,00"');
    const date = inputs.find((i) => i.includes('name="paidOn"'));
    expect(date).toContain('type="date"');
    expect(date).toContain('value="2026-11-29"');
    expect(date).toContain('min="2026-11-10"');
    expect(html).toContain('<option value="bank"');
    expect(html).toContain('<option value="cash"');
  });

  it("never suggests a payment date before the invoice date", () => {
    const html = render([invoice({ issueDate: "2026-12-05" })]);
    expect(html).toMatch(/<input[^>]*name="paidOn"[^>]*value="2026-12-05"|<input[^>]*value="2026-12-05"[^>]*name="paidOn"/);
  });

  it("is read-only for the owner role and says why", () => {
    const html = render(invoices, "owner");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<dialog");
    expect(html).toContain("Vetëm administratori ose kontabilisti mund të regjistrojë arkëtime.");
  });

  it("says so when there are no invoices", () => {
    expect(render([])).toContain("Nuk keni lëshuar ende asnjë faturë.");
  });

  it("speaks English too", () => {
    const html = render(invoices, "admin", "en");
    expect(html).toContain(">Collect</button>");
    expect(text(html)).toContain("Partly paid");
  });
});
