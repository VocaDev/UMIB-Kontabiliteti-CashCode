// The Excel buttons next to the CSV ones, on the screens that have them (#183).
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";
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
vi.mock("@/components/business/i18n", () => i18n);
vi.mock("@/components/business/data-page", () => import("./data-page"));
vi.mock("@/components/business/export-link", () => import("./export-link"));
vi.mock("@/components/business/parts", () => import("./parts"));
vi.mock("@/modules/invoices/queries", () => ({ getVatDue: async () => ({ amount: zero, dueDate: "2026-11-20" }), getInvoices: async () => [] }));
vi.mock("@/modules/ledger/opening-queries", () => ({ getActiveOpening: async () => ({ id: "opening" }) }));
// The VAT return of #182 has its own tests (vat-filing.test.tsx); here the steps stay as text.
vi.mock("@/modules/vat/queries", () => ({ getVatReturn: async () => null, countLedgerPurchaseRows: async () => 0 }));
vi.mock("@/modules/ledger/queries", () => ({ getJournal: async () => [] }));
vi.mock("@/modules/periods/close", () => ({ getMonthClose: async () => ({ status: "sealed", sealedAt: null, reason: null, monthHash: null }) }));
vi.mock("@/modules/periods/entry-checks", () => ({ getEntryWarnings: async () => null }));
vi.mock("@/modules/periods/reopen", () => ({ getReopenState: async () => ({ kind: "hidden" }) }));
vi.mock("./reopen-month", () => ({ ReopenMonth: () => null }));
vi.mock("@/modules/tenancy/queries", () => ({ getBusinessSession: async () => null }));
vi.mock("@/lib/demo", () => ({}));
vi.mock("../books/storno-control", () => ({ StornoControl: () => null }));
// The PDF button and its status (#125) read the session; this test is about the Excel and CSV links.
vi.mock("./pdf-export", () => ({ PdfButton: () => null, PdfStatus: () => null }));
// Vitest runs without a config file, so it doesn't know the "@/" alias. Each module is the real one unless said.
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));
vi.mock("@/modules/reports", () => ({ getReports: async () => ({
  chart: { hasMovements: true, balances: [] },
  pl: { revenue: group, expenses: group, profit: zero },
  balance: { assets: group, liabilities: group, equity: group, currentProfit: zero, netWorth: zero },
}) }));

describe("Raportet", () => {
  it("offers each report as Excel, for the month on the screen", async () => {
    renderToStaticMarkup(ReportsScreen());
    const html = renderToStaticMarkup(await render(context, { lang: "sq", t }));
    for (const [path, label] of [["trial-balance", "export.trialBalanceExcel"],
      ["income-statement", "export.incomeStatementExcel"], ["balance-sheet", "export.balanceSheetExcel"]] as const) {
      expect(html).toContain(`href="/api/export/${path}?format=xlsx&amp;period=2026-10"`);
      expect(html).toContain(`>${sq[label]}</a>`);
    }
    expect(html).toContain('href="/api/export/trial-balance?period=2026-10"'); // the CSV stays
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

  it("offers the journal as Excel next to the CSV", async () => {
    const html = await htmlOf(JournalScreen);
    expect(html).toContain('href="/api/export/journal?format=xlsx&amp;period=2026-10"');
    expect(html).toContain('href="/api/export/journal?period=2026-10"');
  });
});
