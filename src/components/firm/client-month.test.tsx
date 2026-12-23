// Periudhat of the open client (#236): the checklist with working links, the seal, and the report after it.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import sq from "../../messages/sq.json";
import type { MonthClose } from "../../modules/periods/close";
import type { OpenDraft } from "../../modules/periods/open-drafts";
import { I18nProvider } from "../shell/i18n";
import { translate, type MessageKey, type MessageVars } from "../shell/messages";
import { ClientPeriodsScreen, ClientVatScreen } from "./client-month";

let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let close: MonthClose;
let reports: object[];
let vat: object | null;
let drafts: OpenDraft[];
let early = "sealed";
vi.mock("../business/data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
let start = "2026-09";
vi.mock("../../modules/periods/start", async (original) => ({ ...(await original<object>()), getFirstRealMonth: async () => start }));
vi.mock("../../modules/periods/actions", () => ({ sealMonth: vi.fn(), sealMonthsBeforeStart: vi.fn(), reopenMonth: vi.fn(), approveReopen: vi.fn(), sendMonthReport: vi.fn(), closeYear: vi.fn() }));
vi.mock("../../modules/reports/year-close", () => ({ getYearClose: async (_: unknown, year: number) => ({ year, closed: null, ready: true,
  items: [{ kind: "ended", state: "done" }], warnings: [], result: BigInt(70000), hasActivity: true }) }));
vi.mock("../../modules/periods/close", () => ({ getMonthClose: async () => close }));
vi.mock("../../modules/periods/entry-checks", async (original) => ({ ...(await original<object>()), getEntryWarnings: async () => ({ afterHours: [], round: [] }) }));
vi.mock("../../modules/periods/open-drafts", () => ({ getOpenDrafts: async () => close.status === "open" ? drafts : [] }));
vi.mock("../../modules/ledger", () => ({ rejectDraft: vi.fn(), errorMessageKey: (code: string) => `ledger.error.${code}` }));
vi.mock("../../modules/invoices/draft-actions", () => ({ removeDraftInvoice: vi.fn() }));
vi.mock("../../modules/periods/owner-queries", () => ({ getMonthReports: async () => reports }));
vi.mock("../../modules/periods/reopen", () => ({ getReopenState: async () => ({ kind: "hidden" }) }));
vi.mock("../../modules/tenancy/queries", () => ({ getBusinessSession: async () => ({ user: { id: "user-1" } }) }));
vi.mock("../../modules/ledger/rent-queries", () => ({ getRentRows: async () => [], withheldTotal: () => BigInt(0) }));
vi.mock("../../modules/ledger/stock-queries", () => ({ getStockMonth: async () => null, needsCount: () => false }));
vi.mock("../../modules/quarter/queries", () => ({ getTaxStatus: async () => ({ small: false, legalForm: "company" }) }));
vi.mock("../../modules/invoices/queries", () => ({ getVatDue: async () => vat }));
vi.mock("../../modules/vat/queries", () => ({ getVatReturn: async () => null, countLedgerPurchaseRows: async () => 0 }));
vi.mock("../business/i18n", () => ({ formatDate: (date: string) => date,
  monthName: (t: (key: string) => string, p: { year: number; month: number }) => `${t(`month.${p.month}`)} ${p.year}` }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

async function screen(Screen: () => ReactNode, role: "admin" | "owner" = "admin", month = 10) {
  const october = { id: "p10", year: 2026, month, status: close.status };
  const context = { db: {}, company: { id: "company-a", vat_registered: true }, role, period: october,
    periods: [october, { id: "p9", year: 2026, month: 9, status: "open" }, { id: "p8", year: 2026, month: 8, status: early }, { id: "p12", year: 2025, month: 12, status: "sealed" }] };
  renderToStaticMarkup(Screen());
  const body = await render(context, { lang: "sq", t: (key: MessageKey, vars?: MessageVars) => translate("sq", key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang="sq">{body}</I18nProvider>);
}

beforeEach(() => {
  reports = [];
  vat = null;
  drafts = [{ id: "d1", kind: "ai", date: "2026-10-04", text: "Druri Plus", amount: BigInt(11800) },
    { id: "d2", kind: "entry", date: "2026-10-05", text: "Qiraja", amount: BigInt(5000) }, { id: "i1", kind: "sales", date: "2026-10-06", text: "Bjeshka", amount: null }];
  close = { status: "open", checklist: { earlierOpen: 1, openDrafts: 1, draftInvoices: 1, debit: "0.00", credit: "0.00", trialBalanceOk: true,
    chainOk: true, vatRequired: true, vatFiled: false, payrollRequired: true, payrollPosted: false, depreciationRequired: true,
    depreciationPosted: false, bankCompared: true, bankOpenLines: 0, bankOk: false, bankIssues: [{ bankName: "TEB", difference: "1.00" }], ready: false } };
});

it("links every open row to its page, the VAT one to TVSH dhe librat, and offers no report before the seal", async () => {
  const html = await screen(ClientPeriodsScreen);
  for (const href of ["#open-drafts", "/vat", "/salaries", "/equipment", "/reconciliation"]) expect(html).toContain(`href="${href}"`);
  expect(html).toContain("Shko te shtator 2026");
  expect(html).toContain(sq["period.seal.notReady"]);
  expect(html).not.toContain(sq["firm.report.button"]);
  // The drafts the first two rows lead to (#388): the AI's are answered on Për miratim, and each can be removed.
  expect(html).toContain('id="open-drafts"');
  for (const text of ["Druri Plus", "118,00 €", "Qiraja", "Bjeshka", 'href="/approve"', "Hiqe: Qiraja", "Hiqe: Bjeshka"]) expect(html).toContain(text);
  // The CEO rejects an entry draft, but a draft invoice is the accountant's.
  const owner = await screen(ClientPeriodsScreen, "owner");
  expect(owner).toContain("Hiqe: Qiraja");
  expect(owner).not.toContain("Hiqe: Bjeshka");
  // Only the months of the open year are listed.
  expect(html).not.toContain("dhjetor 2025");
});

it("seals December only with the year, even when its checklist is ready", async () => {
  close = { status: "open", checklist: { ...(close as { checklist: object }).checklist, ready: true } } as never;
  const december = await screen(ClientPeriodsScreen, "admin", 12);
  expect(december).toContain(sq["year.close.button"]);
  expect(december).not.toContain(sq["period.seal.button"]);
  expect(await screen(ClientPeriodsScreen, "admin", 11)).toContain(sq["period.seal.button"]);
});

it("offers the report after the seal, once, and not to the owner", async () => {
  close = { status: "sealed", sealedAt: "2026-11-05T10:00:00+00:00", reason: "TVSH u dorëzua", monthHash: null };
  const other = { id: "r9", period_id: "p9", year: 2026, month: 9, note: "Shtatori", sent_by_name: null, sent_at: "2026-10-05T10:00:00+00:00", pdf_job_id: "j9", pdfStatus: "done" };
  reports = [other];
  let html = await screen(ClientPeriodsScreen);
  expect(html).toContain(sq["firm.report.button"]);
  expect(html).not.toContain("Shtatori");
  expect(await screen(ClientPeriodsScreen, "owner")).not.toContain(sq["firm.report.button"]);
  reports = [other, { ...other, id: "r10", period_id: "p10", month: 10, note: "Tetori u mbyll" }];
  html = await screen(ClientPeriodsScreen);
  expect(html).toContain("Tetori u mbyll");
  expect(html).not.toContain(sq["firm.report.button"]);
});

it("TVSH dhe librat offers both books, or says the client isn't registered for VAT", async () => {
  expect(await screen(ClientVatScreen)).toContain(sq["firm.vat.notRegistered"]);
  vat = { amount: BigInt(1800), result: BigInt(5400), creditBefore: BigInt(3600), creditLeft: BigInt(0), waitsFor: null, dueDate: "2026-11-20" };
  const html = await screen(ClientVatScreen);
  for (const book of ["sales", "purchases"]) expect(html).toContain(`/api/export/vat-books?book=${book}&amp;period=2026-10"`);
  expect(html).toContain("18,00 €");
});

it("offers to seal the months before the company started in one go, but not to the owner", async () => {
  early = "open";
  start = "2026-10";
  try {
    const html = await screen(ClientPeriodsScreen);
    expect(html).toContain("Vulos 2 muajt para fillimit");
    expect(html).toContain("Vulos muajt nga gusht 2026 deri në shtator 2026");
    expect(html).toContain("Shko te gusht 2026");
    expect(await screen(ClientPeriodsScreen, "owner")).not.toContain("para fillimit");
    // From August on the company worked, so its months are sealed one at a time.
    start = "2026-08";
    expect(await screen(ClientPeriodsScreen)).not.toContain("para fillimit");
  } finally { early = "sealed"; start = "2026-09"; }
});
