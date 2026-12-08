// "Vulos muajin" on Muaji (#178): the checklist, the button and dialog, and the sealed month.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import type { Checklist, MonthClose } from "../../modules/periods/close";
import { SEAL_ERROR_KEYS } from "../../modules/periods/errors";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { MonthScreen } from "./month";

// The screen hands its render function to PeriodPage, which reads the session. Here we call it with our own data.
let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let close: MonthClose;
let ledgerPurchases = 0;
const zero = vi.hoisted(() => BigInt(0));
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({ formatDate: (date: string) => date, monthName: () => "tetor 2026" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/periods/actions", () => ({ sealMonth: vi.fn() }));
vi.mock("@/modules/periods/close", () => ({ getMonthClose: async () => close }));
vi.mock("@/modules/invoices/queries", () => ({ getVatDue: async () => ({ amount: zero, dueDate: "2026-11-20" }), getInvoices: async () => [] }));
vi.mock("@/modules/ledger/opening-queries", () => ({ getActiveOpening: async () => ({ id: "opening" }) }));
// The VAT return of #182 has its own tests (vat-filing.test.tsx); here the steps stay as text.
vi.mock("@/modules/vat/queries", () => ({ getVatReturn: async () => null, countLedgerPurchaseRows: async () => ledgerPurchases }));
// Vitest runs without a config file, so it doesn't know the "@/" alias. Each module is the real one unless said.
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const checklist = (over: Partial<Checklist> = {}): Checklist => ({ earlierOpen: 0, openDrafts: 0, draftInvoices: 0,
  debit: "1180.00", credit: "1180.00", trialBalanceOk: true, chainOk: true,
  vatRequired: false, vatFiled: false, bankOk: true, bankIssues: [], ready: true, ...over });

async function screen(role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq") {
  const context = { db: {}, company: { id: "company-a", vat_registered: true }, role,
    period: { id: "11111111-1111-4111-8111-111111111111", year: 2026, month: 10, status: close.status },
    periods: [{ id: "p9", year: 2026, month: 9, status: "open" }, { id: "p8", year: 2026, month: 8, status: "open" }] };
  renderToStaticMarkup(MonthScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const button = (html: string, label: string) => html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];

beforeEach(() => { close = { status: "open", checklist: checklist() }; ledgerPurchases = 0; });

describe("Muaji, an open month", () => {
  it("shows the checklist with the trial balance and offers the seal with a confirm dialog and a required reason", async () => {
    for (const role of ["admin", "accountant"] as const) {
      const html = await screen(role);
      expect(html).toContain("Bilanci vërtetues është në balancë: debi 1 180,00 €, kredi 1 180,00 €");
      expect(html).toContain(sq["period.close.drafts.done"]);
      expect(button(html, sq["period.seal.button"])).not.toContain("disabled=");
      expect(html).toContain("<dialog");
      expect(html).toContain("Vulos tetor 2026");
      expect(html.match(/<input[^>]*name="reason"[^>]*>/)?.[0]).toContain('required=""');
      // B42: the dialog checks the reason itself, so the message is Albanian, not the browser's.
      expect(html).toMatch(/<form[^>]*noValidate=""/);
    }
  });

  it("asks for a reason that isn't blank (B42)", async () => {
    const { reasonMissing } = await import("./seal-month");
    expect(reasonMissing(null)).toBe(true);
    expect(reasonMissing("   ")).toBe(true);
    expect(reasonMissing("TVSH-ja u dorëzua")).toBe(false);
    expect(sq["period.seal.reasonRequired"]).toBe("Shkruani arsyen e vulosjes.");
  });

  it("says when purchase book rows come from entries, not supplier invoices (B32)", async () => {
    expect(await screen()).not.toContain("Rreshta në librin e blerjeve");
    ledgerPurchases = 2;
    const html = await screen();
    expect(html).toContain(sq["data.noPurchases"]);
    expect(html).toContain("Rreshta në librin e blerjeve nga regjistrimet, jo nga faturat e furnitorëve: 2.");
    expect(await screen("admin", "en")).toContain("Purchase book rows from posted entries, not from supplier invoices: 2.");
  });

  it("disables the seal and says what is missing", async () => {
    close = { status: "open", checklist: checklist({ openDrafts: 2, draftInvoices: 1, earlierOpen: 9, trialBalanceOk: false,
      chainOk: false, credit: "1000.00", ready: false }) };
    const html = await screen();
    expect(button(html, sq["period.seal.button"])).toContain('disabled=""');
    expect(html).toContain(sq["period.seal.notReady"]);
    expect(html).toContain("Drafte regjistrimesh ende të hapura: 2");
    expect(html).toContain("Fatura ende në draft: 1");
    expect(html).toContain("Muaj të mëparshëm ende të hapur: 9");
    expect(html).toContain("debi 1 180,00 €, kredi 1 000,00 €");
    expect(html).toContain(sq["period.close.chain.open"]);
    expect(html).toContain('href="/business-documents"');
    expect(html).not.toContain("<dialog");
    // B17: the way to the earlier month that is still open.
    expect(button(html, "Shko te tetor 2026")).toBeTruthy();
  });

  it("offers no way to an earlier month when they are all sealed", async () => {
    expect(await screen()).not.toContain("Shko te");
  });

  it("goes to the first earlier month still open, across years (B17)", async () => {
    const { firstOpenBefore } = await import("./month-close");
    const month = (year: number, m: number, status: "open" | "sealed" = "open") => ({ id: `${year}-${m}`, year, month: m, status });
    const periods = [month(2026, 3), month(2026, 1, "sealed"), month(2025, 12), month(2026, 2), month(2026, 11)];
    expect(firstOpenBefore(periods, month(2026, 10))?.id).toBe("2025-12");
    expect(firstOpenBefore(periods, month(2025, 12))).toBeUndefined();
  });

  it("asks for the VAT return of a month with VAT lines, and names a bank that doesn't add up", async () => {
    close = { status: "open", checklist: checklist({ vatRequired: true, vatFiled: false, bankOk: false, ready: false,
      bankIssues: [{ bankName: "ProCredit", difference: "50.00" }, { bankName: "TEB", difference: "-12.30" }] }) };
    const html = await screen();
    expect(button(html, sq["period.seal.button"])).toContain('disabled=""');
    expect(html).toContain(sq["period.close.vat.open"]);
    expect(html).toContain("ProCredit: ekstrakti dhe librat ndryshojnë me 50,00 € në fund të muajit");
    expect(html).toContain("TEB: ekstrakti dhe librat ndryshojnë me −12,30 € në fund të muajit");
    expect(html.match(/href="\/business-bank"/g)).toHaveLength(2);
    expect(html).not.toContain(sq["period.close.bank.done"]);
  });

  it("shows the filed VAT and the banks that add up as done, and no VAT row when none is needed", async () => {
    close = { status: "open", checklist: checklist({ vatRequired: true, vatFiled: true }) };
    let html = await screen();
    expect(html).toContain(sq["period.close.vat.done"]);
    expect(html).toContain(sq["period.close.bank.done"]);
    close = { status: "open", checklist: checklist() };
    html = await screen();
    expect(html).not.toContain(sq["period.close.vat.done"]);
    expect(html).not.toContain(sq["period.close.vat.open"]);
  });

  it("lets the owner read the checklist but not seal, and says why", async () => {
    const html = await screen("owner");
    expect(html).toContain(sq["period.close.trial.done"].split(":")[0]);
    expect(button(html, sq["period.seal.button"])).toContain('disabled=""');
    expect(html).toContain(sq["period.seal.noRole"]);
    expect(html).not.toContain("<dialog");
  });

  it("speaks English too", async () => {
    const html = await screen("admin", "en");
    expect(button(html, "Seal the month")).toBeTruthy();
    expect(html).toContain(en["period.close.drafts.done"]);
  });
});

describe("Muaji, a sealed month", () => {
  it("shows it as locked, with the Kosovo date and time, the reason and the hash, and no seal button", async () => {
    close = { status: "sealed", sealedAt: "2026-11-29T23:30:00+00:00", reason: "TVSH u dorëzua", monthHash: "ab".repeat(32) };
    const html = await screen();
    expect(html).toContain(sq["period.sealed.title"]);
    expect(html).toContain("Vulosur më 30.11.2026 në 00:30");
    expect(html).toContain("Arsyeja: TVSH u dorëzua");
    expect(html).toContain("ab".repeat(32));
    expect(html).toContain(sq["period.sealed.tag"]);
    expect(button(html, sq["period.seal.button"])).toBeUndefined();
    expect(html).not.toContain(sq["business.month.checklist"]);
  });
});

describe("the texts", () => {
  it("have a message in both languages for every error of the seal, and for KX016 and KX017", () => {
    for (const key of [...Object.values(SEAL_ERROR_KEYS), "errors.KX016", "errors.KX017"]) {
      for (const messages of [sq, en] as Record<string, string>[]) expect(messages[key], key).toBeTruthy();
    }
  });
});
