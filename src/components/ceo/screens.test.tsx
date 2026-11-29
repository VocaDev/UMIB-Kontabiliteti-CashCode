import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getVerification } from "../../modules/audit/queries";
import { getOwnerBankQuestions } from "../../modules/bank/owner-queries";
import { getBookCash } from "../../modules/bank/queries";
import { getDocumentsPage } from "../../modules/documents/queries";
import { getOwnerInvoices, type OwnerInvoice } from "../../modules/invoices/owner-queries";
import { getVatDue } from "../../modules/invoices/queries";
import { getOwnerDrafts, getOwnerRecentEntries } from "../../modules/ledger/owner-queries";
import { getPostingAccounts } from "../../modules/ledger/queries";
import type { PeriodContext } from "../../modules/periods/queries";
import { getReports } from "../../modules/reports/queries";
import { VerificationScreen } from "../books/verification";
import type { T } from "../business/i18n";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang } from "../shell/messages";
import { OwnerDocumentsScreen } from "./documents";
import { OwnerInvoicesScreen } from "./invoices";
import { OwnerReportsScreen } from "./reports";
import { OwnerSummaryScreen } from "./summary";

vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));
vi.mock("@/components/shell/messages", async () => await import("../shell/messages"));
vi.mock("@/components/shell/i18n", async () => await import("../shell/i18n"));
vi.mock("@/components/shell/server", () => ({ readLang: () => "sq" }));
vi.mock("@/components/ui", async () => await import("../ui"));
vi.mock("@/lib/money", async () => await import("../../lib/money"));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
vi.mock("@/modules/documents/actions", () => ({ approveDraft: vi.fn(), confirmUpload: vi.fn(), requestUpload: vi.fn() }));
vi.mock("@/modules/ledger", () => ({ errorMessageKey: vi.fn() }));
vi.mock("@/modules/periods/calendar", async () => await import("../../modules/periods/calendar"));
vi.mock("@/components/business/data-page", () => ({ CompanyPage: () => null }));
vi.mock("@/components/business/i18n", async () => await import("../business/i18n"));
vi.mock("@/components/business/parts", async () => await import("../business/parts"));
vi.mock("@/lib/demo", () => ({ getHashChain: vi.fn() }));
vi.mock("@/modules/audit/queries", async () => await import("../../modules/audit/queries"));
vi.mock("../../modules/audit/queries", () => ({ getVerification: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("../business/data-page", () => ({ PeriodPage: () => null, CompanyPage: () => null }));
vi.mock("../../modules/bank/owner-queries", () => ({ getOwnerBankQuestions: vi.fn() }));
vi.mock("../../modules/bank/queries", () => ({ getBookCash: vi.fn() }));
vi.mock("../../modules/documents/queries", () => ({ getDocumentsPage: vi.fn() }));
vi.mock("../../modules/invoices/owner-queries", () => ({ getOwnerInvoices: vi.fn() }));
vi.mock("../../modules/invoices/queries", () => ({ getVatDue: vi.fn() }));
vi.mock("../../modules/ledger/owner-queries", () => ({ getOwnerDrafts: vi.fn(), getOwnerRecentEntries: vi.fn() }));
vi.mock("../../modules/ledger/queries", () => ({ getPostingAccounts: vi.fn() }));
vi.mock("../../modules/reports/queries", () => ({ getReports: vi.fn() }));

const cents = BigInt;
const period = { id: "jan", status: "open", year: 2027, month: 1 } as const;
const previous = { id: "dec", status: "sealed", year: 2026, month: 12 } as const;
function context(role: PeriodContext["role"], status: "open" | "sealed" = "open"): PeriodContext {
  return {
    company: { id: "c1", name: "Furra", vat_registered: true }, role,
    period: { ...period, status }, periods: [period, previous],
  } as PeriodContext;
}
type Screen = () => ReactElement<{ render: (context: PeriodContext, i18n: { lang: Lang; t: T }) => Promise<ReactNode> }>;
const render = async (screen: Screen, context: PeriodContext, lang: Lang) => {
  const content = await screen().props.render(context, { lang, t: (key, vars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{content}</I18nProvider>);
};
const invoice = (overrides: Partial<OwnerInvoice> = {}): OwnerInvoice => ({
  id: "i1", kind: "sales", number: "SH-1", partnerName: "Bjeshka", issueDate: "2026-09-01",
  dueDate: "2026-10-01", grossTotal: cents(10000), amountOpen: cents(9700), amountPaid: cents(300), ...overrides,
});
const amountLine = { accountCode: "4", nameSq: "Të hyrat nga shitja", nameEn: "Sales revenue", amount: cents(10000) };
const figure = (total: number, lines = [amountLine]) => ({ total: cents(total), lines });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getReports).mockImplementation(async ({ period }) => ({
    chart: { hasMovements: true, balances: [
      { id: "ar", closing: cents(12300) }, { id: "ap", closing: cents(-4500) },
    ] } as Awaited<ReturnType<typeof getReports>>["chart"],
    pl: { revenue: figure(period.id === "dec" ? 7100 : 10000), expenses: figure(2500), profit: cents(7500) },
    balance: { assets: figure(22300), liabilities: figure(4500), equity: figure(10300), netWorth: cents(17800), currentProfit: cents(7500) },
  }));
  vi.mocked(getBookCash).mockResolvedValue(cents(10000));
  vi.mocked(getPostingAccounts).mockResolvedValue(new Map([["receivables", "ar"], ["payables", "ap"]]));
  vi.mocked(getVatDue).mockResolvedValue({ amount: cents(1200), dueDate: "2027-02-20" });
  vi.mocked(getOwnerBankQuestions).mockResolvedValue([
    { id: "b", booking_date: "2027-01-20", counterparty: "Bank", reference: "BANK-1", amount: cents(-10000) },
  ]);
  vi.mocked(getOwnerDrafts).mockResolvedValue([
    { id: "d1", entry_date: "2027-01-20", description: "Draft 1", question: "Draft question?", grp: "ask_owner", total: cents(1000) },
    { id: "d2", entry_date: "2027-01-21", description: "Draft 2", question: "Hidden question?", grp: "decide", total: null },
  ]);
  vi.mocked(getOwnerRecentEntries).mockResolvedValue([
    { id: "j1", entry_no: "RK-1", entry_date: "2027-01-21", description: "Posted entry", total: cents(7550) },
  ]);
  vi.mocked(getOwnerInvoices).mockResolvedValue([
    ...Array.from({ length: 5 }, (_, i) => invoice({ id: `i${i}`, number: `SALE-${i}` })),
    invoice({ id: "p", kind: "purchase", number: "PURCHASE-1", dueDate: null }),
  ]);
  vi.mocked(getDocumentsPage).mockImplementation(async ({ role, company }) => ({
    canPost: role === "admin", questions: [], documents: [{ id: "doc", companyId: company.id, fileName: "Invoice.pdf",
      status: "reading", mimeType: "application/pdf", sizeBytes: 100, uploadedAt: "2027-01-21T12:00:00Z" }],
  }));
});

describe.each(["owner", "admin"] as const)("CEO summary for %s membership", (role) => {
  it.each(["sq", "en"] as const)("shows the accountant's read-only summary lede in %s", async (lang) => {
    const html = await render(OwnerSummaryScreen, context(role), lang);
    const month = lang === "sq" ? "janar 2027" : "January 2027";
    const lede = lang === "sq"
      ? "Librat i mban kontabilisti juaj. Këtu keni qasje vetëm për lexim."
      : "Your accountant keeps the books. You can view them here in read-only mode.";
    expect(html).not.toContain(translate(lang, "business.summary.lede", { company: "Furra", month }));
    expect(html).toContain(`Furra, ${month}. ${lede}`);
  });

  it("shows questions, an open month, whole previous month figures and separate current invoice amounts in Albanian", async () => {
    const html = await render(OwnerSummaryScreen, context(role), "sq");
    for (const label of ["Kontabilisti ka 2 pyetje për ju", "Draft question?", "BANK-1", "Shifrat mund të ndryshojnë",
      "I gjithë muaji i kaluar (dhjetor 2026) · 71,00 €", "Faturat e hapura sot", "Fatura të tjera të hapura · 1",
      "Gjendja në libra në fund të muajit, më 31.01.2027", "SALE-0", "PURCHASE-1", "Me vonesë", "Pa afat",
      "20.02.2027", "RK-1", "Draft 2", "Te kontabilisti", 'href="/send-documents"']) expect(html).toContain(label);
    for (const label of ["Hidden question?", "SALE-4", "Kontrolluar nga kontabilisti", "<button", "<form"]) expect(html).not.toContain(label);
    expect(getBookCash).toHaveBeenCalledWith(expect.objectContaining({ role }), expect.anything(), true);
  });

  it("shows a sealed month in English and hides absent questions, comparison and VAT", async () => {
    vi.mocked(getOwnerBankQuestions).mockResolvedValue([]);
    vi.mocked(getOwnerDrafts).mockResolvedValue([]);
    vi.mocked(getVatDue).mockResolvedValue(null);
    const selected = context(role, "sealed");
    const html = await render(OwnerSummaryScreen, { ...selected, periods: [selected.period],
      company: { ...selected.company, vat_registered: false } }, "en");
    expect(html).toContain("Checked by your accountant ✓");
    expect(html).toContain("Open invoices today");
    expect(html).toContain("There are no drafts waiting for your accountant.");
    for (const label of ["Whole previous month", "questions for you", "VAT due", "figures may change", "<button", "<form"]) {
      expect(html).not.toContain(label);
    }
  });
});

describe.each(["owner", "admin"] as const)("CEO documents for %s membership", (role) => {
  it.each(["sq", "en"] as const)("renders the actual upload and CEO statuses in %s without draft approval", async (lang) => {
    const documents = (["reading", "waiting", "done", "rejected"] as const).map((status) => ({
      id: status, status, companyId: "c1", fileName: `${status}.pdf`, mimeType: "application/pdf",
      sizeBytes: 100, uploadedAt: "2027-01-21T23:30:00Z",
    }));
    vi.mocked(getDocumentsPage).mockResolvedValue({
      documents, canPost: role === "admin", questions: [{ id: "draft", companyId: "c1", documentId: "reading",
        partnerName: "Partner", amount: "10.00", entryDate: "2027-01-21", question: "Hidden draft", changed: false,
        reason: "", confidence: null, grp: "ask_owner", hasLines: true }],
    });
    const html = await render(OwnerDocumentsScreen, context(role), lang);
    const [upload, waiting, done, rejected] = lang === "sq"
      ? ["Zgjidhni skedarin", "Te kontabilisti", "U regjistrua", "Refuzuar"]
      : ["Choose a file", "With your accountant", "Recorded", "Rejected"];
    for (const label of [upload, "reading.pdf", "waiting.pdf", "22.01.2027"]) expect(html).toContain(label);
    expect(html.split(waiting)).toHaveLength(3);
    expect(html).toMatch(new RegExp(`bg-warn-bg text-warn"[^>]*><span[^>]*></span>${waiting}</span>`));
    expect(html).toMatch(new RegExp(`bg-ok-bg text-ok"[^>]*><span[^>]*></span>${done}</span>`));
    expect(html).toMatch(new RegExp(`bg-bad-bg text-bad"[^>]*><span[^>]*></span>${rejected}</span>`));
    expect(html).not.toMatch(/Hidden draft|<form|>(Po|Yes|Post|Approve|Pay|Seal|Mirato|Paguaj|Vulos)<\/button>/);
    expect(getDocumentsPage).toHaveBeenCalledWith(expect.objectContaining({ role, company: expect.objectContaining({ id: "c1" }) }));
  });
});

describe.each(["owner", "admin"] as const)("CEO invoices for %s membership", (role) => {
  it.each(["sq", "en"] as const)("renders sales and purchase invoices, balances and status in %s", async (lang) => {
    vi.mocked(getOwnerInvoices).mockResolvedValue([
      invoice(), invoice({ id: "p", kind: "purchase", number: "BL-1", dueDate: null, amountOpen: cents(0), amountPaid: cents(10000) }),
      invoice({ id: "open", amountOpen: cents(10000), amountPaid: cents(0) }),
    ]);
    const html = await render(OwnerInvoicesScreen, context(role), lang);
    const labels = lang === "sq"
      ? ["Faturë shitjeje</p>", "Faturë blerjeje</p>", "E hapur sot", "Pa afat"]
      : ["Sales invoice</p>", "Purchase invoice</p>", "Open today", "No due date"];
    for (const label of [...labels, "31.01.2027", "SH-1", "BL-1", "01.10.2026"]) expect(html).toContain(label);
    for (const [status, tone] of [["open", "bg-info-bg text-link"], ["partlyPaid", "bg-warn-bg text-warn"], ["paid", "bg-ok-bg text-ok"]] as const) {
      const label = translate(lang, `invoiceList.status.${status}`);
      expect(html).toMatch(new RegExp(`${tone}"[^>]*><span[^>]*></span>${label}</span>`));
    }
    expect(html).not.toMatch(/<button|<form|href="\/sales/);
    expect(getOwnerInvoices).toHaveBeenCalledWith(expect.objectContaining({ role, period }), "throughPeriod");
  });

  it("shows the empty state", async () => {
    vi.mocked(getOwnerInvoices).mockResolvedValue([]);
    expect(await render(OwnerInvoicesScreen, context(role), "en")).toContain("There are no posted invoices through this month.");
  });
});

describe.each(["owner", "admin"] as const)("CEO reports for %s membership", (role) => {
  it.each(["sq", "en"] as const)("renders both statements, explanations and read-only downloads in %s", async (lang) => {
    const html = await render(OwnerReportsScreen, context(role), lang);
    for (const label of lang === "sq" ? ["Shpjego", "Të hyrat nga shitja"] : ["Explain", "Sales revenue"]) expect(html).toContain(label);
    expect(html.match(/<details /g)).toHaveLength(6);
    expect(html).toContain("/api/export/income-statement?format=xlsx&amp;period=2027-01");
    expect(html).toContain("/api/export/balance-sheet?format=xlsx&amp;period=2027-01");
    expect(html).not.toMatch(/<button|<form|PDF/);
    expect(getReports).toHaveBeenCalledWith(expect.objectContaining({ role, period }));
  });
});

describe.each(["owner", "admin"] as const)("CEO verification for %s membership", (role) => {
  it.each(["sq", "en"] as const)("renders the existing verification with only its read action in %s", async (lang) => {
    const hash = "b".repeat(64);
    vi.mocked(getVerification).mockResolvedValue({
      chain: [{ seq: "1", entry_no: "RK-1", entry_date: "2027-01-21", hash, prev_hash: "0".repeat(64) }],
      result: { status: "valid" },
    });
    const html = await render(VerificationScreen, context(role), lang);
    expect(html).toContain(hash);
    expect(html).toContain("RK-1");
    expect(html).toContain('action="/verification"');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(`>${translate(lang, "books.verify.now")}</button>`);
    expect(getVerification).toHaveBeenCalledWith(expect.objectContaining({ role }));
  });
});
