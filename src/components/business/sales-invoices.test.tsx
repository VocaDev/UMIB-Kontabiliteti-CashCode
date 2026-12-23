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
  partnerName: "Hotel Bjeshka", grossTotal: cents(118000), amountPaid: cents(0), amountOpen: cents(118000), reversal: null, ...over,
});
const invoices = [
  invoice(),
  invoice({ id: "i2", number: "SH-2026-0002", amountPaid: cents(30000), amountOpen: cents(88000) }),
  invoice({ id: "i3", number: "SH-2026-0003", amountPaid: cents(118000), amountOpen: cents(0), dueDate: null }),
];
// November is open, December is the next month, October is sealed.
const posting = { today: "2026-11-29", openMonths: ["2026-11"], sealedMonths: [{ month: "2026-10", sealedBy: "" }] };
const render = (rows: SalesInvoice[], role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq") =>
  renderToStaticMarkup(
    <I18nProvider initialLang={lang}>
      <SalesInvoiceList invoices={rows} companyId="c1" role={role} posting={posting}
        t={(key, vars) => translate(lang, key, vars)} />
    </I18nProvider>,
  );
// "1 180,00" is drawn with the cents in their own span; this puts the text back together.
const text = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ ,/g, ",");

describe("SalesInvoiceList", () => {
  it("shows number, date, customer, total, open amount and status of each invoice", () => {
    const html = render(invoices);
    const shown = text(html);
    for (const part of ["SH-2026-0001", "10.11.2026", "Hotel Bjeshka", "Afati 30.11.2026", "Gjithsej", "Pa paguar"]) {
      expect(shown).toContain(part);
    }
    expect(shown).toContain("E hapur");
    expect(shown).toContain("Paguar pjesërisht");
    expect(shown).toContain("E paguar");
    expect(html).toContain('href="/sales/p1"');
  });

  it("has the PDF button of each invoice, for every role", () => {
    const html = renderToStaticMarkup(<I18nProvider initialLang="sq"><SalesInvoiceList invoices={invoices} companyId="c1" role="owner"
      posting={posting} t={(key, vars) => translate("sq", key, vars)} pdf={({ number }) => <button>{`PDF ${number}`}</button>} /></I18nProvider>);
    expect(html.match(/PDF SH-2026-000\d/g)).toEqual(["PDF SH-2026-0001", "PDF SH-2026-0002", "PDF SH-2026-0003"]);
  });

  it("has 'Arkëto' on open and partly paid invoices only", () => {
    const html = render(invoices);
    expect(html.match(/>Arkëto<\/button>/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Arkëto faturën SH-2026-0001"');
    expect(html).not.toContain('aria-label="Arkëto faturën SH-2026-0003"');
  });

  it("fills the dialog with the open amount, today's date in the checked date field, and bank or cash", () => {
    const html = render([invoices[1]]);
    const inputs = html.match(/<input[^>]*>/g) ?? [];
    expect(inputs.find((i) => i.includes('inputMode="decimal"'))).toContain('value="880,00"');
    const date = inputs.find((i) => i.includes('name="paidOn"'));
    expect(date).toContain('value="29.11.2026"');
    expect(date).not.toContain('type="date"');
    expect(html).toContain('<option value="bank"');
    expect(html).toContain('<option value="cash"');
  });

  it("never suggests a payment date before the invoice date", () => {
    const html = render([invoice({ issueDate: "2026-12-05" })]);
    expect(html).toMatch(/<input[^>]*name="paidOn"[^>]*value="05.12.2026"|<input[^>]*value="05.12.2026"[^>]*name="paidOn"/);
  });

  it("keeps a reversed invoice in the list as Stornuar, with its Storno and nothing to collect (F6)", () => {
    const reversed = invoice({ id: "i4", number: "SH-2026-0004", amountOpen: cents(0),
      reversal: { id: "s1", entryNo: "RK-2026-0009", entryDate: "2026-11-20" } });
    const html = render([invoices[0], reversed]);
    const shown = text(html);
    expect(shown).toMatch(/SH-2026-0004 .*Stornuar Gjithsej/);
    expect(shown).toContain("Stornuar me RK-2026-0009 më 20.11.2026");
    expect(html).toMatch(/href="\/journal#entry-[^"]+"[^>]*>Stornuar me RK-2026-0009/);
    expect(html).not.toContain('aria-label="Arkëto faturën SH-2026-0004"');
    expect(html.match(/>Arkëto<\/button>/g)).toHaveLength(1);
    expect(text(render([reversed], "admin", "en"))).toContain("Reversed");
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
