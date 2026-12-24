// Përmbledhja (#218): "Kërkon vëmendjen tuaj" lists the AI drafts that wait, with the same card
// as Dokumentet, the next deadline under it, and "Fotografo faturën" that uploads from here.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import type { OwnerBankQuestion } from "../../modules/bank/owner-queries";
import type { DocumentsPage, DraftCard } from "../../modules/documents/types";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { SummaryScreen } from "./summary";

// The screen hands its render function to PeriodPage, which reads the session. Here we call it with our own data.
let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let page: DocumentsPage;
let vatAmount = BigInt(0);
let openLines = 0;
let asked: OwnerBankQuestion[] = [];
const zero = vi.hoisted(() => BigInt(0));
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({ formatDate: (date: string) => date, monthName: () => "tetor 2026" }));
vi.mock("./decision-cards", () => ({ DecisionCards: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/modules/documents", () => ({ getDocumentsPage: async () => page }));
vi.mock("@/modules/documents/requests", () => ({ getDocumentRequests: async () => requests }));
vi.mock("@/modules/bank", () => ({ getBookCash: async () => zero }));
vi.mock("@/modules/bank/owner-queries", () => ({ countOpenBankLines: async () => openLines, getOwnerBankQuestions: async () => asked }));
vi.mock("../../modules/bank/matching-actions", () => ({ answerClientQuestion: vi.fn() }));
vi.mock("@/modules/tenancy/queries", () => ({ getBusinessSession: async () => ({ user: { id: "me" } }) }));
vi.mock("@/modules/invoices/queries", () => ({ getVatDue: async () => ({ amount: vatAmount, result: vatAmount, creditBefore: BigInt(0), creditLeft: BigInt(0), waitsFor: null, dueDate: "2026-11-20" }) }));
vi.mock("@/modules/ledger/queries", () => ({ getAiActivity: async () => [] }));
vi.mock("@/modules/ledger/owner-queries", () => ({ getOwnerTrend: async () => [] }));
vi.mock("@/modules/reports", () => ({
  getOpenAmounts: async () => ({}),
  getReports: async () => ({ chart: { hasMovements: true }, pl: { profit: zero, revenue: { total: zero }, expenses: { total: zero } } }),
}));
vi.mock("../../modules/documents/actions", () => ({
  approveDraft: vi.fn(), confirmUpload: vi.fn(), fulfilDocumentRequest: vi.fn(), rejectDraftReply: vi.fn(), requestUpload: vi.fn(),
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias. Each module is the real one unless said.
vi.mock("@/components/shell/i18n", () => import("../shell/i18n"));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/modules/documents/actions", () => import("../../modules/documents/actions"));
vi.mock("@/modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

let requests: { status: string }[] = [];

const draft = (id: string, partnerName: string, amount: string): DraftCard => ({
  id, companyId: "company-a", documentId: `doc-${id}`, partnerName, amount, entryDate: "2026-10-05",
  question: `Fatura e ${partnerName}, ${amount} €?`, changed: false, reason: "Furnitori i njohur.", confidence: null,
  grp: "decide", hasLines: true, canChange: true, lines: [], warnings: [], lastEntries: [],
});

async function screen({ role = "admin", lang = "sq", status = "sealed" }: { role?: string; lang?: Lang; status?: string } = {}) {
  const context = { db: {}, company: { id: "company-a", name: "Arberia Tech" }, role,
    period: { id: "p10", year: 2026, month: 10, status } };
  renderToStaticMarkup(SummaryScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const buttons = (html: string) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, text]) => ({ attrs, text }));
const filled = (html: string) => buttons(html).filter((b) => b.attrs.includes("bg-action")).map((b) => b.text);

beforeEach(() => {
  page = { documents: [], questions: [], canPost: true };
  vatAmount = BigInt(0);
  openLines = 0;
  asked = [];
});

describe("Përmbledhja, Kërkon vëmendjen tuaj (#218)", () => {
  it("lists every waiting draft with Po, Pse?, Ndrysho and Jo, and counts them in the title", async () => {
    page.questions = [draft("d1", "Prona SH.P.K.", "120.00"), draft("d2", "KEDS", "48.30")];
    const html = await screen();
    expect(html).toContain("Fatura e Prona SH.P.K., 120.00 €?");
    expect(html).toContain("Fatura e KEDS, 48.30 €?");
    expect(html).toMatch(new RegExp(`${sq["business.summary.attention"]}<span[^>]*>2</span>`));
    expect(buttons(html).filter((b) => b.text === sq["business.yes"])).toHaveLength(2);
    expect(buttons(html).filter((b) => b.text === sq["business.no"])).toHaveLength(2);
    expect(html).toContain(sq["business.why"]);
    expect(html).toContain(sq["business.change"]);
    expect(html).not.toContain(sq["business.summary.allClear"]);
  });

  it("keeps one filled button on the page: the first Po while drafts wait, else Fotografo faturën", async () => {
    page.questions = [draft("d1", "Prona SH.P.K.", "120.00"), draft("d2", "KEDS", "48.30")];
    expect(filled(await screen())).toEqual([sq["business.yes"]]);
    page.questions = [];
    expect(filled(await screen())).toEqual([sq["business.photo"]]);
  });

  it("gives the owner the questions with Jo but not Po", async () => {
    page = { documents: [], questions: [draft("d1", "Prona SH.P.K.", "120.00")], canPost: false };
    const html = await screen({ role: "owner" });
    expect(html).toContain("Fatura e Prona SH.P.K., 120.00 €?");
    expect(buttons(html).map((b) => b.text)).not.toContain(sq["business.yes"]);
    expect(buttons(html).map((b) => b.text)).toContain(sq["business.no"]);
    // Without "Po", the filled button stays on "Fotografo faturën".
    expect(filled(html)).toEqual([sq["business.photo"]]);
  });

  it("puts the next VAT deadline under the list, with the link to Muaji", async () => {
    vatAmount = BigInt(231640);
    page.questions = [draft("d1", "Prona SH.P.K.", "120.00")];
    // The money format groups thousands with a no-break space.
    const html = (await screen()).replace(/[  ]/g, " ");
    expect(html).toContain("Deri më 2026-11-20: TVSH-ja për tetor 2026, 2 316,40 €.");
    expect(html).toContain('href="/month"');
    expect(html.indexOf("Fatura e Prona")).toBeLessThan(html.indexOf("Deri më 2026-11-20"));
  });

  it("says all is clear when nothing waits, and never says the AI isn't available", async () => {
    for (const lang of ["sq", "en"] as const) {
      const html = await screen({ lang });
      expect(html).toContain((lang === "sq" ? sq : en)["business.summary.allClear"]);
      expect(html).not.toMatch(/ende nuk|not available yet|isn't on yet/);
    }
  });

  it("uploads from the summary: Fotografo faturën opens the back camera, not a link away", async () => {
    const html = await screen();
    expect(buttons(html).map((b) => b.text)).toContain(sq["business.photo"]);
    expect(html).not.toContain('href="/business-documents"');
    const input = html.match(/<input[^>]*type="file"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('accept="image/*"');
    expect(input).toContain('capture="environment"');
  });

  it("counts only the drafts that wait: the title number follows the list and is gone at 0", async () => {
    const title = (html: string) => html.match(/<h2[^>]*>Kërkon vëmendjen tuaj(?:<span[^>]*>(\d+)<\/span>)?<\/h2>/)?.[1];
    page.questions = [draft("d1", "Prona SH.P.K.", "120.00"), draft("d2", "KEDS", "48.30"), draft("d3", "IPKO", "25.00")];
    expect(title(await screen())).toBe("3");
    page.questions = page.questions.slice(1);
    expect(title(await screen())).toBe("2");
    page.questions = [];
    const html = await screen();
    expect(html).toContain(">Kërkon vëmendjen tuaj</h2>");
    expect(title(html)).toBeUndefined();
  });

  it("notes the open bank lines with a link to Banka, and then doesn't say all is clear (#355)", async () => {
    expect(await screen()).not.toContain("Lëvizje bankare që presin");
    openLines = 3;
    const html = await screen();
    expect(html).toContain("Lëvizje bankare që presin të lidhen me librat: 3.");
    expect(html).toContain('href="/business-bank"');
    expect(html).not.toContain(sq["business.summary.allClear"]);
  });

  it("gives the admin an invited accountant's question with a field, but not his own question (#355)", async () => {
    asked = [{ id: "l1", booking_date: "2026-10-12", counterparty: null, reference: null, amount: BigInt(-45000),
      question: "Për çfarë ishte?", askedBy: "accountant" }];
    const html = await screen();
    expect(html).toContain("Kontabilisti ka një pyetje për ju");
    expect(html).toContain("Për çfarë ishte?");
    expect(html).toContain(sq["bank.question.answer.send"]);
    expect(await screen({ role: "accountant" })).not.toContain("Për çfarë ishte?");
    asked = [{ ...asked[0], askedBy: "me" }];
    expect(await screen()).not.toContain("Për çfarë ishte?");
  });

  it("tells the owner that an invited accountant asked for something (#330)", async () => {
    expect(await screen()).not.toContain("Kontabilisti ju ka kërkuar");
    requests = [{ status: "open" }, { status: "open" }, { status: "fulfilled" }];
    const html = await screen();
    expect(html).toContain("Kontabilisti ju ka kërkuar dokumente ose përgjigje: 2.");
    expect(html).toContain('href="/business-documents"');
    expect(html).not.toContain(sq["business.summary.allClear"]);
    expect(await screen({ role: "accountant" })).not.toContain("Kontabilisti ju ka kërkuar");
    requests = [];
  });
});
