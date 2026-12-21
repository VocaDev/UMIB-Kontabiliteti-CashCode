import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getVerification } from "../../modules/audit/queries";
import { getOwnerHashedEntry } from "../../modules/audit/owner-queries";
import { getOwnerBankQuestions } from "../../modules/bank/owner-queries";
import { getBookCash } from "../../modules/bank/queries";
import { getDocumentsPage } from "../../modules/documents/queries";
import { getDocumentRequests } from "../../modules/documents/requests";
import { getOwnerInvoices, getOwnerVatReturn, type OwnerInvoice } from "../../modules/invoices/owner-queries";
import { todayInKosovo } from "../../modules/invoices/payment";
import { getVatDue } from "../../modules/invoices/queries";
import { getOwnerAccountCard, getOwnerDrafts, getOwnerRecentEntries, getOwnerTrend } from "../../modules/ledger/owner-queries";
import { getPostingAccounts } from "../../modules/ledger/queries";
import type { PeriodContext } from "../../modules/periods/queries";
import { getReports } from "../../modules/reports/queries";
import { getPdfJob } from "../../modules/exports/pdf";
import type { T } from "../business/i18n";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang } from "../shell/messages";
import { OwnerDocumentsScreen } from "./documents";
import { OwnerInvoicesScreen } from "./invoices";
import { pdfPollDecision } from "./pdf-polling-status";
import { OwnerReportsScreen } from "./reports";
import { OwnerSummaryScreen } from "./summary";
import { percentChange, UpcomingPayments } from "./summary-figures";
import { OwnerVerificationScreen } from "./verification";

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
vi.mock("../../modules/audit/owner-queries", () => ({ getOwnerHashedEntry: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: (props: React.ComponentProps<"a">) => <a {...props} />,
}));
vi.mock("../business/data-page", () => ({ PeriodPage: () => null, CompanyPage: () => null }));
vi.mock("../../modules/bank/matching-actions", () => ({ answerClientQuestion: vi.fn() }));
vi.mock("../../modules/bank/owner-queries", () => ({ getOwnerBankQuestions: vi.fn() }));
vi.mock("../../modules/bank/queries", () => ({ getBookCash: vi.fn() }));
vi.mock("../../modules/documents/queries", () => ({ getDocumentsPage: vi.fn() }));
vi.mock("../../modules/invoices/owner-queries", () => ({ getOwnerInvoices: vi.fn(), getOwnerVatReturn: vi.fn() }));
vi.mock("../../modules/invoices/queries", () => ({ getVatDue: vi.fn() }));
vi.mock("../../modules/invoices/payment", async (load) => ({
  ...await load<typeof import("../../modules/invoices/payment")>(), todayInKosovo: vi.fn(),
}));
vi.mock("../../modules/ledger/owner-queries", () => ({
  getOwnerAccountCard: vi.fn(), getOwnerDrafts: vi.fn(), getOwnerRecentEntries: vi.fn(), getOwnerTrend: vi.fn(),
}));
vi.mock("@/modules/exports/pdf-actions", () => ({ requestPdf: vi.fn() }));
vi.mock("@/modules/exports/pdf", async () => await import("../../modules/exports/pdf"));
vi.mock("../../modules/exports/pdf", () => ({ getPdfJob: vi.fn() }));
vi.mock("../../modules/ledger/queries", () => ({ getPostingAccounts: vi.fn() }));
vi.mock("../../modules/reports/queries", () => ({ getReports: vi.fn() }));
vi.mock("../../modules/reports/ledger-actions", () => ({ loadLedgerLines: vi.fn() }));

const cents = BigInt;
const period = { id: "jan", status: "open", year: 2027, month: 1 } as const;
const previous = { id: "dec", status: "sealed", year: 2026, month: 12 } as const;
const from = vi.fn();
const rpc = vi.fn();
const eq = vi.fn();
const order = vi.fn();
const inJobs = vi.fn();
function context(role: PeriodContext["role"], status: "open" | "sealed" = "open"): PeriodContext {
  return {
    db: { from, rpc } as unknown as PeriodContext["db"],
    company: { id: "c1", name: "Furra", vat_registered: true }, role,
    period: { ...period, status }, periods: [period, previous],
  } as PeriodContext;
}
type Screen = () => ReactElement<{ render: (context: PeriodContext, i18n: { lang: Lang; t: T }) => Promise<ReactNode> }>;
const render = async (screen: Screen, context: PeriodContext, lang: Lang) => {
  const content = await screen().props.render(context, { lang, t: (key, vars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{content}</I18nProvider>);
};
type PostedInvoice = Extract<OwnerInvoice, { draft: false }>;
const invoice = (overrides: Partial<PostedInvoice> = {}): PostedInvoice => ({
  id: "i1", kind: "sales", draft: false, number: "SH-1", partnerName: "Bjeshka", issueDate: "2026-09-01",
  dueDate: "2026-10-01", grossTotal: cents(10000), amountOpen: cents(9700), amountPaid: cents(300),
  netTotal: cents(8000), vatTotal: cents(2000), ...overrides,
});
const draftInvoice = {
  ...invoice(), id: "draft", draft: true, number: "DRAFT-77",
  netTotal: null, vatTotal: null, grossTotal: null, amountOpen: null, amountPaid: cents(0),
} as const;
const amountLine = { accountCode: "4", nameSq: "Të hyrat nga shitja", nameEn: "Sales revenue", amount: cents(10000) };
const figure = (total: number, lines = [amountLine]) => ({ total: cents(total), lines });
const job = "0b0c0d0e-0000-4000-8000-000000000001";
const account = { id: "ar", code: "2410", nameSq: "Blerësit", nameEn: "Customers", type: "asset" as const,
  opening: cents(11300), debit: cents(1000), credit: cents(0), closing: cents(12300) };

beforeEach(() => {
  vi.clearAllMocks();
  const empty = { data: [], error: null };
  const query = { ...empty, select: () => query, eq, order, limit: () => query, range: () => query, in: inJobs };
  from.mockReturnValue(query);
  eq.mockReturnValue(query);
  order.mockReturnValue(query);
  inJobs.mockResolvedValue(empty);
  rpc.mockResolvedValue(empty);
  vi.mocked(todayInKosovo).mockReturnValue("2027-01-21");
  vi.mocked(getOwnerTrend).mockResolvedValue([
    { period: previous, profit: cents(0), income: cents(0), expenses: cents(0) },
    { period, profit: cents(-1320), income: cents(0), expenses: cents(1320) },
  ]);
  vi.mocked(getOwnerAccountCard).mockResolvedValue([]);
  vi.mocked(getReports).mockImplementation(async ({ period }) => ({
    chart: { hasMovements: true, balances: [
      account,
      { ...account, id: "ap", code: "4010", nameSq: "Furnitorët", nameEn: "Suppliers", type: "liability",
        opening: cents(-3500), debit: cents(0), credit: cents(1000), closing: cents(-4500) },
      { ...account, id: "none", code: "0000", opening: cents(0), debit: cents(0), credit: cents(0), closing: cents(0) },
    ] },
    pl: { revenue: figure(period.id === "dec" ? 7100 : 10000), expenses: figure(2500), profit: cents(7500) },
    balance: { assets: figure(22300), liabilities: figure(4500), equity: figure(10300), netWorth: cents(17800), currentProfit: cents(7500) },
  }));
  vi.mocked(getBookCash).mockResolvedValue(cents(10000));
  vi.mocked(getPostingAccounts).mockResolvedValue(new Map([["receivables", "ar"], ["payables", "ap"]]));
  vi.mocked(getVatDue).mockResolvedValue({ amount: cents(1200), result: cents(1200), creditBefore: cents(0), creditLeft: cents(0), waitsFor: null, dueDate: "2027-02-20" });
  vi.mocked(getOwnerVatReturn).mockResolvedValue(null);
  vi.mocked(getOwnerBankQuestions).mockResolvedValue([
    { id: "b", booking_date: "2027-01-20", counterparty: "Bank", reference: "BANK-1", amount: cents(-10000),
      question: "Për çfarë ishte kjo pagesë?", askedBy: "accountant" },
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

it("shows all 12 months of the selected year with Kosovo closure dates", async () => {
  eq.mockImplementationOnce(() => ({ eq: eq.mockResolvedValueOnce({
    data: [{ month: 1, status: "sealed", sealed_at: "2027-01-31T23:30:00Z" }], error: null,
  }) }));
  const html = await render(OwnerSummaryScreen, context("owner"), "sq");
  expect(from).toHaveBeenCalledWith("periods");
  expect(eq.mock.calls.slice(0, 2)).toEqual([["company_id", "c1"], ["year", 2027]]);
  for (let month = 1; month <= 12; month++) {
    expect(html).toContain(`${translate("sq", `month.${month}` as Parameters<T>[0])} 2027`);
  }
  expect(html.match(/E hapur/g)).toHaveLength(11);
  expect(html).toContain("Mbyllur nga kontabilisti më 01.02.2027");
});

it("lists sent reports newest first and links only completed PDFs", async () => {
  const report = { year: 2027, month: 1, sent_by_name: "Arta", sent_at: "2027-02-01T12:00:00Z" };
  rpc.mockResolvedValueOnce({ error: null, data: [
    { ...report, id: "new", note: "Newest report", pdf_job_id: job },
    { ...report, id: "pending", note: "Older report", pdf_job_id: "pending" },
    { ...report, id: "missing", note: "Oldest report", pdf_job_id: "missing" },
  ] });
  inJobs.mockResolvedValueOnce({ error: null, data: [{ id: job, status: "done" }, { id: "pending", status: "running" }] });
  const html = await render(() => OwnerReportsScreen({ tab: "sent" }), context("owner"), "en");
  expect(html).toContain("January 2027");
  expect(html).toContain("01.02.2027");
  expect(html).toContain("Arta");
  expect(html.indexOf("Newest report")).toBeLessThan(html.indexOf("Older report"));
  expect(html.indexOf("Older report")).toBeLessThan(html.indexOf("Oldest report"));
  expect(html.match(/href="\/api\/export\/pdf\/[^"]+"/g)).toEqual([`href="/api/export/pdf/${job}"`]);
  expect(html).toContain("The PDF is being prepared.");
  expect(html).toContain("The PDF is unavailable.");
  expect(inJobs).toHaveBeenCalledExactlyOnceWith("id", [job, "pending", "missing"]);
});

it("shows only the three latest sent reports on the summary", async () => {
  rpc.mockResolvedValueOnce({ error: null, data: [1, 2, 3, 4].map((id) => ({
    id, note: `Report note ${id}`, year: 2027, month: id, sent_at: "2027-05-01T12:00:00Z", pdf_job_id: `job-${id}`,
  })) });
  const html = await render(OwnerSummaryScreen, context("owner"), "en");
  expect(html.match(/Report note \d/g)).toEqual(["Report note 1", "Report note 2", "Report note 3"]);
  expect(html).toContain('href="/reports?tab=sent"');
});

it.each([undefined, "PGRST202", "PGRST205", "42P01", "42883"])("shows an empty sent reports list (%s)", async (code) => {
  if (code) rpc.mockResolvedValueOnce({ data: null, error: { code } });
  expect(await render(() => OwnerReportsScreen({ tab: "sent" }), context("owner"), "en"))
    .toContain("No reports from the accountant yet.");
  expect(inJobs).not.toHaveBeenCalled();
});

it("A16 · reads reports and requests only for the CEO's open company", async () => {
  const owner = context("owner");
  await render(() => OwnerReportsScreen({ tab: "sent" }), owner, "en");
  expect(rpc).toHaveBeenCalledExactlyOnceWith("list_month_reports", { p_company_id: "c1" });
  await getDocumentRequests(owner);
  expect(from.mock.calls).toEqual([["document_requests"], ["document_requests"]]);
  expect(eq.mock.calls.filter(([column]) => column === "company_id")).toEqual([
    ["company_id", "c1"], ["company_id", "c1"],
  ]);
});

it("shows the requests empty state while the table is missing", async () => {
  const missing = { data: null, error: { code: "PGRST205" } };
  const query = { select: () => query, eq: () => query, order: () => query, limit: () => missing, range: () => missing };
  from.mockReturnValue(query);
  expect(await render(OwnerDocumentsScreen, context("owner"), "en")).toContain("There are no document requests.");
});

it("rounds comparison tenths exactly and omits undefined profit comparisons", () => {
  expect(percentChange(cents(100), cents(0), "sq")).toBeNull();
  expect(percentChange(cents(100), cents(-100), "sq", true)).toBeNull();
  expect(percentChange(cents(-200), cents(-100), "sq", true)).toBeNull();
  expect(percentChange(cents(-100), cents(100), "en", true)).toBeNull();
  expect(percentChange(cents(0), cents(100), "sq", true)).toBe("−100,0%");
  expect(percentChange(cents(2001), cents(2000), "en")).toBe("+0.1%");
  expect(percentChange(cents("90071992547409999123456"), cents("45035996273704999561728"), "sq")).toBe("+100,0%");
});

describe.each(["sq", "en"] as const)("CEO payment groups in %s", (lang) => {
  const payments = (invoices: OwnerInvoice[], vat: { amount: bigint; dueDate: string } | null = null) =>
    renderToStaticMarkup(<UpcomingPayments {...{ invoices, vat }} month="01/2027" today="2027-01-21"
      t={(key, vars) => translate(lang, key, vars)} />);
  const heading = translate(lang, "ceo.due.title", { date: "21.01.2027" });
  const overdue = lang === "sq" ? "Me vonesë" : "Overdue";
  const empty = lang === "sq" ? "Nuk ka pagesa me afat në 30 ditët e ardhshme."
    : "There are no payments due in the next 30 days.";

  it("lists overdue purchases and VAT once in date order with an exact total, before upcoming payments", () => {
    const html = payments([
      invoice({ id: "recent", kind: "purchase", partnerName: "Recent overdue", dueDate: "2027-01-20", amountOpen: cents(2) }),
      invoice({ id: "oldest", kind: "purchase", partnerName: "Oldest overdue", dueDate: "2027-01-18", amountOpen: cents("9007199254740993") }),
      invoice({ id: "today", kind: "purchase", partnerName: "Due today", dueDate: "2027-01-21" }),
      invoice({ id: "day30", kind: "purchase", partnerName: "Due day 30", dueDate: "2027-02-20" }),
      invoice({ id: "day31", kind: "purchase", partnerName: "Due day 31", dueDate: "2027-02-21", amountOpen: cents(5) }),
      invoice({ id: "paid", kind: "purchase", partnerName: "Paid supplier", dueDate: "2027-01-01", amountOpen: cents(0) }),
    ], { amount: cents(6), dueDate: "2027-01-19" });
    expect(html).toContain(heading);
    const [past, upcoming] = html.split(heading);
    expect(past).toContain(`${overdue} · 90 071 992 547 410,01 €`);
    expect(past.split(overdue)).toHaveLength(2);
    const vat = translate(lang, "ceo.due.vat", { month: "01/2027" });
    expect(past.indexOf("Oldest overdue")).toBeLessThan(past.indexOf(vat));
    expect(past.indexOf(vat)).toBeLessThan(past.indexOf("Recent overdue"));
    expect(html.split(vat)).toHaveLength(2);
    expect(upcoming).toContain("Due today");
    expect(upcoming).toContain("Due day 30");
    expect(past).not.toMatch(/Due today|Due day 30/);
    expect(upcoming).not.toMatch(/overdue|1[89]\.01\.2027|20\.01\.2027/i);
    expect(html).not.toMatch(/Due day 31|Paid supplier/);
    expect(upcoming).toContain(translate(lang, "ceo.due.other", { count: 1, amount: "0,05" }));
  });

  it("omits an empty overdue group and shows VAT beyond day 30 below the upcoming list", () => {
    const html = payments([
      invoice({ kind: "purchase", partnerName: "Due day 30", dueDate: "2027-02-20" }),
    ], { amount: cents(6), dueDate: "2027-02-21" });
    const [upcomingList, belowList] = html.split("</ul>");
    const vatLine = lang === "sq" ? "TVSH për 01/2027: 0,06 €, afati 21.02.2027"
      : "VAT for 01/2027: 0,06 €, due 21.02.2027";
    expect(html).not.toContain(`${overdue} ·`);
    expect(upcomingList).toContain("Due day 30");
    expect(upcomingList).not.toContain("21.02.2027");
    expect(belowList).toContain(`${vatLine}</p>`);
    expect(html.split("21.02.2027")).toHaveLength(2);
  });

  it.each([0, -6])("hides VAT beyond day 30 when its amount is %i cents", (amount) => {
    expect(payments([], { amount: cents(amount), dueDate: "2027-02-21" })).toBe(payments([]));
  });

  it("states that only the upcoming window is empty when there are overdue payments", () => {
    const html = payments([], { amount: cents(6), dueDate: "2027-01-19" });
    expect(html).toContain(`${overdue} · 0,06 €`);
    expect(html).toContain(empty);
  });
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
      "I gjithë muaji i kaluar (dhjetor 2026) · 71,00 €", "Faturat e hapura sot", "Fatura të tjera të hapura · 1 · 97,00 €",
      "Gjendja në libra në fund të muajit, më 31.01.2027", "SALE-0", "Me vonesë",
      "20.02.2027", "RK-1", "Draft 2", "Te kontabilisti", 'href="/send-documents"']) expect(html).toContain(label);
    for (const label of ["Hidden question?", "SALE-4", "PURCHASE-1"]) expect(html).not.toContain(label);
    // The questions are at the top, each with a field for the answer (#355, #389). Everything else on the page is read only.
    expect(html.indexOf("Për çfarë ishte kjo pagesë?")).toBeLessThan(html.indexOf("Fitimi"));
    expect(html).toContain("Përgjigjja juaj");
    expect(html.match(/<form/g)).toHaveLength(2);
    expect(html.match(/<button/g)).toHaveLength(2);
    expect(getBookCash).toHaveBeenCalledWith(expect.objectContaining({ role }), expect.anything(), true);
  });

  it.each(["sq", "en"] as const)("shows the chart, comparison, due list and checked-through month in %s", async (lang) => {
    vi.mocked(getOwnerInvoices).mockResolvedValue([
      invoice({ id: "overdue", kind: "purchase", partnerName: "Overdue supplier", dueDate: "2027-01-20" }),
      invoice({ id: "day30", kind: "purchase", partnerName: "Day 30", dueDate: "2027-02-20" }),
      invoice({ id: "day31", kind: "purchase", partnerName: "Day 31", dueDate: "2027-02-21", amountOpen: cents(22) }),
      invoice({ id: "undated", kind: "purchase", partnerName: "Undated", dueDate: null, amountOpen: cents(33) }),
    ]);
    const html = await render(OwnerSummaryScreen, context(role), lang);
    for (const label of ["−13,20", "0,00", "Overdue supplier", "Day 30", "0,55", 'href="/summary?chart=income"']) expect(html).toContain(label);
    for (const label of ["Day 31", "Undated"]) expect(html).not.toContain(label);
    expect(html.match(/>12<span[^>]*>,00<\/span>/g)).toHaveLength(1);
    expect(html.indexOf("Overdue supplier")).toBeLessThan(html.indexOf("Day 30"));
    expect(html).toContain(lang === "sq" ? "+40,8%" : "+40.8%");
    expect(html).toContain(lang === "sq" ? "Dhjetor 2026 dhe muajt para tij" : "December 2026 and earlier");
    const gap = { ...previous, id: "nov", month: 11, status: "open" } as const;
    expect(await render(OwnerSummaryScreen, { ...context(role), periods: [period, previous, gap] }, lang))
      .not.toContain(lang === "sq" ? "dhe muajt para tij" : "and earlier");
    const beforeGap = { ...previous, id: "oct", month: 10 };
    expect(await render(OwnerSummaryScreen, { ...context(role), periods: [period, previous, gap, beforeGap] }, lang))
      .toContain(lang === "sq" ? "Tetor 2026 dhe muajt para tij" : "October 2026 and earlier");
    const income = await render(() => OwnerSummaryScreen({ chartMetric: "income" }), context(role), lang);
    expect(income).toContain('href="/summary?chart=income" aria-current="page"');
    expect(income).not.toContain("−13,20");
    expect(income).not.toMatch(/NaN|Infinity/);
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

it.each(["sq", "en"] as const)("dates the live summary lists in %s and explains their time basis for past months", async (lang) => {
  const current = await render(OwnerSummaryScreen, context("owner"), lang);
  const past = await render(OwnerSummaryScreen, { ...context("owner"), period: previous }, lang);
  const [open, due, note] = lang === "sq" ? [
    "Faturat e hapura sot, më 21.01.2027",
    "Çfarë duhet të paguani në 30 ditët e ardhshme, nga 21.01.2027",
    "Këto lista pasqyrojnë gjendjen e sotme. Gjendja në libra më sipër i përket fundit të muajit të zgjedhur.",
  ] : [
    "Open invoices today, 21.01.2027",
    "What you need to pay in the next 30 days from 21.01.2027",
    "These lists reflect today’s position. The book balances above are for the end of the selected month.",
  ];
  for (const html of [current, past]) {
    expect(html).toContain(`${open}</h3>`);
    expect(html).toContain(`${due}</h3>`);
  }
  expect(past).toContain("31.12.2026");
  expect(past.split(note)).toHaveLength(2);
  expect(current).not.toContain(note);
});

it.each([
  ["sq", 1234, "TVSH-ja për janar 2027 është dorëzuar në EDI: 12,34 €, numri EDI-17."],
  ["en", 1234, "VAT for January 2027 was filed in EDI: 12,34 €, reference EDI-17."],
  ["sq", -1234, "TVSH-ja për janar 2027 është dorëzuar në EDI: kreditim prej 12,34 €, numri EDI-17."],
  ["en", -1234, "VAT for January 2027 was filed in EDI: 12,34 € credit, reference EDI-17."],
  ["sq", 0, "TVSH-ja për janar 2027 është dorëzuar në EDI: nuk ka TVSH për t’u paguar (0,00 €), numri EDI-17."],
  ["en", 0, "VAT for January 2027 was filed in EDI: no VAT due (0,00 €), reference EDI-17."],
] as const)("shows one %s filing note for %i cents and omits the VAT deadline", async (lang, amount, note) => {
  vi.mocked(todayInKosovo).mockReturnValue("2027-02-21");
  vi.mocked(getOwnerInvoices).mockResolvedValue([]);
  vi.mocked(getOwnerVatReturn).mockResolvedValue({ toPay: cents(Math.max(amount, 0)), creditLeft: cents(Math.max(-amount, 0)), ref: "EDI-17" });
  const selected = context("owner");
  const html = await render(OwnerSummaryScreen, selected, lang);
  expect(html.split(note)).toHaveLength(2);
  expect(html).not.toMatch(/20\.02\.2027|Me vonesë|Overdue/);
  expect(html).toContain(translate(lang, "ceo.due.none"));
  expect(getOwnerVatReturn).toHaveBeenCalledExactlyOnceWith(selected);
  expect(getVatDue).not.toHaveBeenCalled();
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
        reason: "", confidence: null, grp: "ask_owner", hasLines: true, canChange: true, lines: [], warnings: [], lastEntries: [] }],
    });
    const html = await render(OwnerDocumentsScreen, context(role), lang);
    const [upload, waiting, done, rejected] = lang === "sq"
      ? ["Zgjidhni skedarin", "Te kontabilisti", "U regjistrua", "Refuzuar"]
      : ["Choose a file", "With your accountant", "Recorded", "Rejected"];
    for (const label of [upload, "reading.pdf", "waiting.pdf", "22.01.2027"]) expect(html).toContain(label);
    expect(html.split(waiting)).toHaveLength(3);
    expect(html).toMatch(new RegExp(`<span[^>]*rounded-full bg-warn"></span>${waiting}</span>`));
    expect(html).toMatch(new RegExp(`<span[^>]*rounded-full bg-ok"></span>${done}</span>`));
    expect(html).toMatch(new RegExp(`<span[^>]*rounded-full bg-bad"></span>${rejected}</span>`));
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
    const sales = await render(OwnerInvoicesScreen, context(role), lang);
    const purchases = await render(() => OwnerInvoicesScreen({ tab: "purchases" }), context(role), lang);
    const labels = lang === "sq"
      ? ["E hapur sot", "Pa afat"]
      : ["Open today", "No due date"];
    expect(sales).not.toContain("BL-1");
    expect(purchases).not.toContain("SH-1");
    expect(sales).toContain('href="/invoices?tab=sales" aria-current="page"');
    expect(purchases).toContain('href="/invoices?tab=purchases" aria-current="page"');
    expect(sales).toMatch(/(?:Shitjet|Sales)<span[^>]*>· 2<\/span>/);
    expect(purchases).toMatch(/(?:Blerjet|Purchases)<span[^>]*>· 1<\/span>/);
    expect(sales).toContain(lang === "sq" ? "Shitjet · 2 fatura" : "Sales · 2 invoices");
    expect(purchases).toContain(lang === "sq" ? "Blerjet · 1 fatura" : "Purchases · 1 invoices");
    const html = sales + purchases;
    for (const label of [...labels, "31.01.2027", "SH-1 · 01.09.2026", "BL-1 · 01.09.2026", "01.10.2026",
      lang === "sq" ? "Vlera pa TVSH" : "Amount excluding VAT"]) expect(html).toContain(label);
    expect(sales).toMatch(/>160<span[^>]*>,00<\/span>/);
    expect(sales).toMatch(/>197<span[^>]*>,00<\/span>/);
    for (const [status, tone] of [["open", "bg-link"], ["partlyPaid", "bg-warn"], ["paid", "bg-ok"]] as const) {
      const label = translate(lang, `invoiceList.status.${status}`);
      expect(html).toMatch(new RegExp(`<span[^>]*rounded-full ${tone}"></span>${label}</span>`));
    }
    expect(sales).toMatch(new RegExp(`<span[^>]*rounded-full bg-warn"></span>${translate(lang, "ceo.invoices.overdue")}</span>`));
    expect(html).not.toMatch(/href="\/sales|method="post"/);
    expect(getOwnerInvoices).toHaveBeenCalledWith(expect.objectContaining({ role, period }), "throughPeriod");
  });

  it.each(["sq", "en"] as const)("explains missing invoice numbers after the empty state in %s", async (lang) => {
    vi.mocked(getOwnerInvoices).mockResolvedValue([]);
    const html = await render(OwnerInvoicesScreen, context(role), lang);
    expect(html).toContain(translate(lang, "ceo.invoices.none"));
    expect(html).toContain(lang === "sq" ? "Shitjet · 0 fatura" : "Sales · 0 invoices");
    const note = lang === "sq"
      ? "Lista përfshin faturat e regjistruara që janë lëshuar deri në fund të muajit të zgjedhur."
      : "This list covers recorded invoices issued through the end of the selected month.";
    expect(html).toContain(note);
    expect(html.indexOf(note)).toBeGreaterThan(html.indexOf("</header>"));
    expect(html.indexOf(note)).toBeGreaterThan(html.indexOf(translate(lang, "ceo.invoices.none")));
    const [label, ...reasons] = lang === "sq" ? [
      "Pse mungon një numër?",
      "Regjistrimi është importuar ose futur me dorë pa faturë.",
      "Fatura është anuluar me një regjistrim të mëvonshëm.",
      "Fatura është lëshuar pas muajit të zgjedhur.",
    ] : [
      "Why is a number missing?",
      "The entry was imported or entered by hand without an invoice.",
      "A later entry cancelled the invoice.",
      "The invoice was issued after the selected month.",
    ];
    const disclosure = html.slice(html.indexOf(note)).match(/<details[^>]*>[\s\S]*?<\/details>/)?.[0];
    expect(disclosure).toContain(`>${label}</summary>`);
    expect(disclosure?.match(/<li>[^<]*<\/li>/g)).toEqual(reasons.map((reason) => `<li>${reason}</li>`));
  });

  it.each(["sq", "en"] as const)("filters and searches stored invoices in %s", async (lang) => {
    vi.mocked(getOwnerInvoices).mockResolvedValue([
      invoice({ id: "paid", number: "PAID-03", amountOpen: cents(0) }),
      draftInvoice,
      invoice({ id: "old", number: "OVERDUE-12", partnerName: "Furra Bjeshka" }),
    ]);
    const filtered = await render(() => OwnerInvoicesScreen({ filter: "overdue", search: "furra" }), context(role), lang);
    expect(filtered).toContain("OVERDUE-12");
    expect(filtered).not.toMatch(/DRAFT-77|PAID-03/);
    expect(filtered).toContain("status=draft&amp;q=furra");
    expect(filtered).toContain('status=overdue&amp;q=furra" aria-current="true"');
    const drafts = await render(() => OwnerInvoicesScreen({ filter: "draft", search: "77" }), context(role), lang);
    expect(drafts).toContain("DRAFT-77");
    expect(drafts).not.toMatch(/OVERDUE-12|PAID-03/);
    expect(drafts).toContain(lang === "sq" ? "Draft, pa u regjistruar" : "Draft, unposted");
    const sorted = await render(() => OwnerInvoicesScreen({ sortBy: "number" }), context(role), lang);
    expect(sorted.indexOf("DRAFT-77")).toBeLessThan(sorted.indexOf("OVERDUE-12"));
    expect(sorted.indexOf("OVERDUE-12")).toBeLessThan(sorted.indexOf("PAID-03"));
  });
});

it.each(["sq", "en"] as const)("shows figures for visible posted invoice cents in %s", async (lang) => {
  vi.mocked(getOwnerInvoices).mockResolvedValue([
    invoice({ netTotal: cents(1001), vatTotal: cents(180), grossTotal: cents(1181), amountOpen: cents(1081) }),
    invoice({ id: "other", number: "SH-20", dueDate: "2027-02-01" }),
    draftInvoice,
  ]);
  const note = lang === "sq" ? "Draftet nuk përfshihen në total." : "Drafts are excluded from totals.";
  const caption = (count: number) => lang === "sq" ? `Shitjet · ${count} fatura` : `Sales · ${count} invoices`;
  const figures = (html: string) => Array.from(
    html.slice(0, html.indexOf("<nav")).matchAll(/>([\d.]+)<span[^>]*>(,\d{2})<\/span><\/span>\s*€/g),
    ([, whole, fraction]) => whole + fraction,
  );
  for (const [filter, expected] of [
    ["all", ["107,81", "111,81", "21,80", "90,01"]],
    ["unpaid", ["107,81", "111,81", "21,80", "90,01"]],
    ["overdue", ["10,81", "11,81", "1,80", "10,01"]],
  ] as const) {
    const html = await render(() => OwnerInvoicesScreen({ filter }), context("owner"), lang);
    expect(figures(html)).toEqual(expected);
    expect(html.slice(0, html.indexOf("<nav"))).toContain(caption(filter === "overdue" ? 1 : 2));
    expect(html.includes(note)).toBe(filter === "all");
  }
  const drafts = await render(() => OwnerInvoicesScreen({ filter: "draft" }), context("owner"), lang);
  expect(drafts).toContain("DRAFT-77");
  expect(drafts).toContain(note);
  expect(drafts).toContain(lang === "sq" ? "Shumat e draftit shfaqen pasi kontabilisti ta regjistrojë faturën."
    : "Draft amounts appear after your accountant posts the invoice.");
  expect(drafts.match(/>–<\/span>/g)).toHaveLength(4);
  expect(figures(drafts)).toEqual(["0,00", "0,00", "0,00", "0,00"]);
  expect(drafts).toContain(caption(0));
  const matched = await render(() => OwnerInvoicesScreen({ search: "SH-20" }), context("owner"), lang);
  expect(matched).toContain(caption(1));
  const noMatches = await render(() => OwnerInvoicesScreen({ search: "UNKNOWN" }), context("owner"), lang);
  expect(noMatches).toContain(translate(lang, "ceo.invoices.noMatches"));
  expect(figures(noMatches)).toEqual(["0,00", "0,00", "0,00", "0,00"]);
});

describe.each(["owner", "admin"] as const)("CEO reports for %s membership", (role) => {
  it.each(["sq", "en"] as const)("renders both statements, explanations and read-only downloads in %s", async (lang) => {
    const income = await render(OwnerReportsScreen, context(role), lang);
    const balance = await render(() => OwnerReportsScreen({ tab: "balance" }), context(role), lang);
    const html = income + balance;
    for (const label of lang === "sq" ? ["Shpjego", "Të hyrat nga shitja"] : ["Explain", "Sales revenue"]) expect(html).toContain(label);
    expect(html.match(/<details /g)).toHaveLength(6);
    expect(html).toContain("/api/export/income-statement?format=xlsx&amp;period=2027-01");
    expect(html).toContain("/api/export/balance-sheet?format=xlsx&amp;period=2027-01");
    expect(income).not.toContain("/api/export/balance-sheet");
    expect(income.match(/<button/g)).toHaveLength(1);
    expect(income).toContain('name="back" value="/reports"');
    expect(income).toContain('name="target" value="jan"');
    expect(getReports).toHaveBeenCalledWith(expect.objectContaining({ role, period }));
  });

  it.each(["sq", "en"] as const)("renders the trial balance, account card and PDF status in %s", async (lang) => {
    vi.mocked(getPdfJob).mockResolvedValue({ id: job, status: "queued", export_kind: "reports", target_id: period.id });
    const trial = await render(() => OwnerReportsScreen({ tab: "trial", pdf: job }), context(role), lang);
    expect(trial).toContain(lang === "sq" ? "Bilanci vërtetues" : "Trial balance");
    expect(trial).not.toContain("Bilanci provues");
    for (const label of [lang === "sq" ? "Blerësit" : "Customers", "2410", "4010",
      "/api/export/trial-balance?format=xlsx&amp;period=2027-01", "/api/export/trial-balance?format=csv&amp;period=2027-01",
      `/reports?tab=card&amp;account=2410&amp;pdf=${job}`]) expect(trial).toContain(label);
    const [trialFigures] = trial.split("<section");
    const trialTable = trial.match(/<table\b.*?<\/table>/)?.[0];
    expect(trialTable?.replace(/<[^>]+>/g, "").match(/10,00/g)).toHaveLength(4);
    const totals = trialFigures.match(/\d+<span class="text-\[0\.8em\]">,00<\/span>/g);
    expect(totals?.map((amount) => amount.split("<")[0])).toEqual(["78", "10", "10", "78"]);
    expect(trial).not.toContain(">0000 ·");
    expect(trialTable).toContain("<tfoot");
    vi.mocked(getOwnerAccountCard).mockResolvedValue([{
      id: "line", account_id: "ar", entry_id: "e1", seq: "1", partner: null, entry_no: "RK-1", entry_date: "2027-01-12", description: "Posting", debit: cents(1000), credit: cents(0),
      running: cents(12300),
    }]);
    vi.mocked(getPdfJob).mockResolvedValue({ id: job, status: "done", export_kind: "reports", target_id: period.id });
    const card = await render(() => OwnerReportsScreen({ tab: "card", accountCode: "2410", pdf: job }), context(role), lang);
    for (const label of ["RK-1", "12.01.2027", "Posting", "113,00", "123,00", `/api/export/pdf/${job}`,
      "/api/export/account-card?account=2410&amp;format=xlsx&amp;period=2027-01"]) expect(card).toContain(label);
    expect(card).toContain("113,00 € + 10,00 € − 0,00 € = 123,00 €");
    expect(getOwnerAccountCard).toHaveBeenCalledWith(expect.objectContaining({ role, period }), account);
    vi.mocked(getOwnerAccountCard).mockResolvedValue([]);
    const changed = await render(() => OwnerReportsScreen({ tab: "card", accountCode: "2410" }), context(role), lang);
    expect(changed).toContain(lang === "sq" ? "Librat ndryshuan gjatë leximit." : "The books changed while loading.");
    expect(changed).not.toContain("/api/export/account-card");
    vi.mocked(getOwnerAccountCard).mockClear();
    const unknown = await render(() => OwnerReportsScreen({ tab: "card", accountCode: "foreign" }), context(role), lang);
    expect(unknown).toContain(lang === "sq" ? "Llogaria nuk u gjet." : "Account not found.");
    expect(unknown).not.toContain("text-[26px]");
    expect(getOwnerAccountCard).not.toHaveBeenCalled();
  });
});

it.each(["sq", "en"] as const)("lists the accounts with movements in Libri i madh, folded, with the trial balance's figures in %s", async (lang) => {
  const html = await render(() => OwnerReportsScreen({ tab: "ledger" }), context("owner"), lang);
  expect(html).toContain(`<a href="/reports?tab=ledger" aria-current="page"`);
  expect(html.match(/<details /g)).toHaveLength(2); // the account with no movement is left out
  const [first] = html.match(/<summary.*?<\/summary>/g)!;
  expect(first).toContain(lang === "sq" ? "2410 · Blerësit" : "2410 · Customers");
  const plain = first.replace(/<[^>]+>/g, "");
  for (const label of lang === "sq" ? ["Saldo fillestare 113,00", "Debi 10,00", "Kredi 0,00", "Saldo përfundimtare 123,00"]
    : ["Opening balance 113,00", "Debit 10,00", "Credit 0,00", "Closing balance 123,00"]) expect(plain).toContain(label);
  expect(html).not.toContain("<table"); // the lines are read when an account is unfolded
  expect(html).toContain('href="/api/export/general-ledger?format=xlsx&amp;period=2027-01"');
});

it("shows the books-changed warning without figures when the last running balance differs from closing", async () => {
  vi.mocked(getOwnerAccountCard).mockResolvedValue([{
    id: "line", account_id: "ar", entry_id: "e1", seq: "1", partner: null, entry_no: "RK-1", entry_date: "2027-01-12", description: "Posting", debit: cents(900), credit: cents(0),
    running: cents(12200),
  }]);
  const card = await render(() => OwnerReportsScreen({ tab: "card", accountCode: account.code }), context("owner"), "en");
  expect(card).toContain(translate("en", "ceo.reports.updated"));
  expect(card).not.toContain("text-[26px]");
});

it("shows four zero figures and a quiet empty state for an unused account", async () => {
  const card = await render(() => OwnerReportsScreen({ tab: "card", accountCode: "0000" }), context("owner"), "en");
  const [figures] = card.split("<section");
  expect(figures.match(/>0<span class="text-\[0\.8em\]">,00<\/span>/g)).toHaveLength(4);
  expect(card).toContain("This account has no entries in the selected month.");
  expect(card).not.toContain("<table");
});

describe.each(["sq", "en"] as const)("CEO report PDF in %s", (lang) => {
  const report = (pdf: string) =>
    render(() => OwnerReportsScreen({ tab: "card", accountCode: "2410", pdf }), context("owner"), lang);

  it.each(["queued", "running"] as const)("polls while %s without a refresh link", async (status) => {
    vi.mocked(getPdfJob).mockResolvedValue({ id: job, status, export_kind: "reports", target_id: period.id });
    const html = await report(job);
    expect(html).toContain(lang === "sq" ? "PDF-ja po përgatitet. Faqja përditësohet vetë."
      : "The PDF is being prepared. This page updates automatically.");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(`href="/reports?tab=card&amp;account=2410&amp;pdf=${job}" aria-current="page"`);
    expect(html).not.toMatch(/>Rifresko<|>Refresh<|href="\/reports\?pdf=|href="\/api\/export\/pdf\//);
  });

  it("offers the download when ready without polling", async () => {
    vi.mocked(getPdfJob).mockResolvedValue({ id: job, status: "done", export_kind: "reports", target_id: period.id });
    const html = await report(job);
    expect(html).toContain(lang === "sq" ? "PDF-ja është gati." : "The PDF is ready.");
    expect(html).toContain(`href="/api/export/pdf/${job}"`);
    expect(html).toContain(lang === "sq" ? ">Shkarko PDF-në</a>" : ">Download PDF</a>");
    expect(html).not.toContain("aria-busy");
  });

  it("shows failed jobs and the failure shortcut without polling", async () => {
    vi.mocked(getPdfJob).mockResolvedValue({ id: job, status: "failed", export_kind: "reports", target_id: period.id });
    for (const id of [job, "failed"]) {
      const html = await report(id);
      expect(html).toContain(lang === "sq" ? "PDF-ja nuk u përgatit. Provoni përsëri."
        : "The PDF could not be prepared. Try again.");
      expect(html).not.toMatch(/aria-busy|href="\/api\/export\/pdf\//);
    }
    expect(getPdfJob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ role: "owner" }), job);
  });

  it("omits status for an unknown job", async () => {
    vi.mocked(getPdfJob).mockResolvedValue(null);
    expect(await report(job)).not.toContain('role="status"');
  });
});

it("stops PDF polling at the three-minute limit", () => {
  expect(pdfPollDecision(1)).toBe("poll");
  expect(pdfPollDecision(59)).toBe("poll");
  expect(pdfPollDecision(60)).toBe("give up");
  expect(pdfPollDecision(61)).toBe("give up");
});

describe.each(["owner", "admin"] as const)("CEO verification for %s membership", (role) => {
  it.each(["sq", "en"] as const)("renders the existing verification with only its read action in %s", async (lang) => {
    const hash = "b".repeat(64);
    vi.mocked(getVerification).mockResolvedValue({
      chain: [{ seq: "1", entry_no: "RK-1", entry_date: "2027-01-21", hash, prev_hash: "0".repeat(64) }],
      result: { status: "valid" },
    });
    const html = await render(OwnerVerificationScreen, context(role), lang);
    expect(html).toContain(hash);
    expect(html).toContain("RK-1");
    expect(html).not.toContain('method="post"');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(`>${translate(lang, "books.verify.now")}</button>`);
    expect(html).toContain(lang === "sq" ? "Si funksionon verifikimi" : "How verification works");
    expect(html).toContain(lang === "sq" ? "Në rregull" : "Valid");
    expect(html).toContain('aria-valuetext=');
    expect(getVerification).toHaveBeenCalledWith(expect.objectContaining({ role }));
  });

  it.each(["sq", "en"] as const)("marks the broken chain and shows only the selected entry’s hashed data in %s", async (lang) => {
    const chain = Array.from({ length: 3 }, (_, index) => ({
      seq: String(index + 1), entry_no: `RK-${index + 1}`, entry_date: "2027-01-21", hash: "b".repeat(64), prev_hash: "a".repeat(64),
    }));
    vi.mocked(getVerification).mockResolvedValue({ chain, result: { status: "broken", seq: "2" } });
    vi.mocked(getOwnerHashedEntry).mockResolvedValue("v2|exact payload");
    const html = await render(() => OwnerVerificationScreen({ entry: "2" }), context(role), lang);
    expect(html).toContain('value="2" max="3"');
    expect(html).toContain(lang === "sq" ? "Mospërputhje në zinxhir" : "Chain mismatch");
    expect(html).toContain(lang === "sq" ? "Zinxhiri është prishur" : "Chain broken");
    expect(html).toContain("a".repeat(64));
    expect(html).toContain("v2|exact payload");
    expect(getOwnerHashedEntry).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ role }), "2");
    vi.mocked(getOwnerHashedEntry).mockClear();
    await render(() => OwnerVerificationScreen({ entry: "9999999" }), context(role), lang);
    expect(getOwnerHashedEntry).not.toHaveBeenCalled();
  });
});
