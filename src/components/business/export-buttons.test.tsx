// The Excel buttons next to the CSV ones, on the screens that have them (#183).
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";
import { I18nProvider } from "../shell/i18n";
import { JournalScreen } from "../books/journal";
import { MonthScreen } from "./month";
import { ReportsScreen } from "./reports";

const zero = BigInt(0);
const group = { total: zero, lines: [] };
const context = { company: { id: "company-a", vat_registered: true }, role: "admin",
  period: { id: "october", year: 2026, month: 10, status: "open" }, periods: [] };
const t = (key: keyof typeof sq) => sq[key];

// The screen hands its render function to PeriodPage, which reads the session. Here we call it with our own data.
let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
const i18n = vi.hoisted(() => ({ formatDate: (date: string) => date, monthName: () => "tetor 2026" }));
vi.mock("./i18n", () => i18n);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/business/i18n", () => i18n);
vi.mock("@/components/business/data-page", () => import("./data-page"));
vi.mock("@/components/business/export-link", () => import("./export-link"));
vi.mock("@/components/business/parts", () => import("./parts"));
vi.mock("../../modules/ledger/rent-queries", () => ({ getRentRows: async () => [], withheldTotal: () => BigInt(0) }));
vi.mock("../../modules/ledger/stock-queries", () => ({ getStockMonth: async () => null, needsCount: () => false }));
const sent = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("../../modules/periods/owner-queries", () => ({ getMonthReports: async () => sent.rows }));
vi.mock("../../modules/quarter/queries", () => ({ getTaxStatus: async () => ({ small: false, legalForm: "company" }) }));
vi.mock("@/modules/invoices/queries", () => ({ getVatDue: async () => ({ amount: zero, result: zero, creditBefore: zero, creditLeft: zero, waitsFor: null, dueDate: "2026-11-20" }), getInvoices: async () => [] }));
vi.mock("@/modules/ledger/opening-queries", () => ({ getActiveOpening: async () => ({ id: "opening" }) }));
// The VAT return of #182 has its own tests (vat-filing.test.tsx); here the steps stay as text.
vi.mock("@/modules/vat/queries", () => ({ getVatReturn: async () => null, countLedgerPurchaseRows: async () => 0 }));
vi.mock("@/modules/ledger/queries", () => ({ getJournal: async () => [] }));
vi.mock("@/modules/periods/close", () => ({ getMonthClose: async () => ({ status: "sealed", sealedAt: null, reason: null, monthHash: null }) }));
vi.mock("@/modules/periods/entry-checks", () => ({ getEntryWarnings: async () => null }));
vi.mock("@/modules/periods/reopen", () => ({ getReopenState: async () => ({ kind: "hidden" }) }));
vi.mock("./reopen-month", () => ({ ReopenMonth: () => null }));
vi.mock("@/modules/tenancy/queries", () => ({ getBusinessSession: async () => null }));
vi.mock("../books/storno-control", () => ({ StornoControl: () => null, StornoRefs: () => null }));
// The PDF button and its status (#125) read the session; here the button is only what it would ask for.
vi.mock("./pdf-export", () => ({ PdfStatus: () => null,
  PdfButton: ({ kind, target, back, label }: Record<string, string>) => <button data-pdf={`${kind} ${target} ${back}`}>{label}</button> }));
// Libri i madh reads its lines when an account is unfolded (general-ledger.test.ts); here only the download.
vi.mock("../../modules/reports/ledger-actions", () => ({ loadLedgerLines: vi.fn() }));
vi.mock("../../modules/ledger/queries", () => ({ getChart: vi.fn() }));
// Vitest runs without a config file, so it doesn't know the "@/" alias. Each module is the real one unless said.
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));
vi.mock("@/modules/reports", () => ({ getReports: async () => ({
  chart: { hasMovements: true, balances: [{ id: "bank", code: "2610", type: "asset", nameSq: "Banka", nameEn: "Bank",
    opening: zero, debit: BigInt(118000), credit: zero, closing: BigInt(118000) }] },
  pl: { revenue: group, expenses: group, profit: zero },
  balance: { assets: group, liabilities: group, equity: group, currentProfit: zero, netWorth: zero },
}) }));

describe("Raportet", () => {
  it("offers each report as Excel, for the month on the screen", async () => {
    renderToStaticMarkup(ReportsScreen());
    const html = renderToStaticMarkup(<I18nProvider initialLang="sq">{await render(context, { lang: "sq", t })}</I18nProvider>);
    for (const [path, label] of [["trial-balance", "export.trialBalanceExcel"],
      ["income-statement", "export.incomeStatementExcel"], ["balance-sheet", "export.balanceSheetExcel"],
      ["general-ledger", "export.generalLedgerExcel"]] as const) {
      expect(html).toContain(`href="/api/export/${path}?format=xlsx&amp;period=2026-10"`);
      expect(html).toContain(`>${sq[label]}</a>`);
    }
    expect(html).toContain('href="/api/export/trial-balance?period=2026-10"'); // the CSV stays
  });

  it("shows an own business what its invited accountant sent, and only then (#330)", async () => {
    const page = async (official?: string) => {
      renderToStaticMarkup(ReportsScreen({ official }));
      return renderToStaticMarkup(<I18nProvider initialLang="sq">{await render(context, { lang: "sq", t })}</I18nProvider>);
    };
    expect(await page()).not.toContain(sq["ceo.reports.sentTitle"]);
    sent.rows = [{ id: "r1", year: 2026, month: 10, sent_at: "2026-11-05T10:00:00Z", sent_by_name: "Vesa", note: "Tetori u mbyll.", pdf_job_id: "j1", pdfStatus: "done" }];
    const html = await page();
    expect(html).toContain(sq["ceo.reports.sentTitle"]);
    expect(html).toContain("Tetori u mbyll.");
    expect(html).toContain('href="/api/export/pdf/j1"');
    expect(await page("/reports/official")).not.toContain("Tetori u mbyll."); // the accountant's own page
    sent.rows = [];
  });
});

const htmlOf = async (screen: () => unknown) => {
  renderToStaticMarkup(screen() as ReactNode);
  return renderToStaticMarkup(await render({ ...context, db: {} }, { lang: "sq", t }));
};

describe("the VAT books and the journal", () => {
  it("offers both VAT books as Excel next to the CSV on Muaji", async () => {
    const html = await htmlOf(MonthScreen);
    for (const book of ["sales", "purchases"]) {
      expect(html).toContain(`href="/api/export/vat-books?book=${book}&amp;format=xlsx&amp;period=2026-10"`);
      expect(html).toContain(`href="/api/export/vat-books?book=${book}&amp;period=2026-10"`);
    }
  });

  it("offers both VAT books as PDF of the month on the screen, and comes back to Muaji", async () => {
    const html = await htmlOf(MonthScreen);
    expect(html).toContain(`<button data-pdf="vat_sales october /month">${sq["export.salesBookPdf"]}</button>`);
    expect(html).toContain(`<button data-pdf="vat_purchases october /month">${sq["export.purchaseBookPdf"]}</button>`);
  });

  it("offers the journal as Excel next to the CSV", async () => {
    const html = await htmlOf(JournalScreen);
    expect(html).toContain('href="/api/export/journal?format=xlsx&amp;period=2026-10"');
    expect(html).toContain('href="/api/export/journal?period=2026-10"');
  });
});
