// Viti and Pasqyrat zyrtare (#238): the list and "Mbylle vitin", the closed year, and the five statements.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import pack from "../../../services/ai/tests/fixtures/annual-pack.json";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { formatMoney } from "../../lib/money";
import { STATEMENTS, toStatement, type StatementKind } from "../../modules/reports/statements";
import type { YearClose } from "../../modules/reports/year-close";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { OfficialStatementsScreen } from "./official-statements";
import { YearEndScreen } from "./year-end";

let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let close: YearClose;
let closed: YearClose["closed"];
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({ formatDate: (date: string) => date, monthName: () => "dhjetor 2025" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("../../modules/periods/actions", () => ({ closeYear: vi.fn() }));
vi.mock("../../modules/ledger/stock-queries", () => ({ getStockMonth: async () => null, needsCount: () => false }));
vi.mock("../../modules/reports/year-close", () => ({ getYearClose: async () => ({ ...close, closed }) }));
vi.mock("../../modules/reports/statements", async (original) => ({ ...(await original<object>()), getClosedYear: async () => closed,
  getStatement: async (_: unknown, year: number, kind: StatementKind) => (expect(year).toBe(2025), toStatement(kind, rows(kind))) }));
vi.mock("../ceo/pdf-status", () => ({ OwnerPdfStatus: async ({ jobId }: { jobId?: string }) => jobId ? <p role="status">{jobId}</p> : null }));
vi.mock("./pdf-export", () => ({
  PdfButton: ({ kind, target, back, label }: Record<string, string>) => <button data-pdf={`${kind} ${target} ${back}`}>{label}</button> }));
vi.mock("../../modules/ledger/owner-queries", () => ({ getOwnerAccountCard: vi.fn() }));
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));
vi.mock("@/modules/periods/calendar", () => import("../../modules/periods/calendar"));

const rows = (kind: StatementKind) => (pack.data[kind] as Record<string, string | null>[]).map(({ name, amount, prior, ...row }) => ({
  ...row, line: row.kind, name_sq: name, name_en: name && `${name} EN`, amount, prior_amount: prior, prior_closing: prior }));

const months = [2024, 2025, 2099].flatMap((year) => [1, 12].map((month) => ({ id: `${year}-${month}`, year, month, status: "open" })));
async function screen(Screen: () => ReactNode, role = "admin", lang: Lang = "sq") {
  renderToStaticMarkup(Screen());
  const body = await render({ db: {}, company: { id: "company-a", name: "Furra Dardania" }, role, period: { id: "p", year: 2025, month: 3 }, periods: months },
    { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").replace(/ ,(\d\d)/g, ",$1");
const button = (html: string) => html.match(new RegExp(`<button[^>]*>${sq["year.close.button"]}</button>`))?.[0];

beforeEach(() => {
  closed = null;
  close = { year: 2025, closed: null, ready: true, warnings: [], result: BigInt(-1250), hasActivity: true,
    items: [{ kind: "ended", state: "done" }, { kind: "months", state: "done" }, { kind: "december", state: "done" }, { kind: "vat", state: "done" }] };
});

describe("Viti", () => {
  it("opens Mbylle vitin for the admin when nothing is missing, and says what will happen", async () => {
    const html = await screen(YearEndScreen);
    expect(button(html)).not.toContain("disabled=");
    const dialog = text(html.match(/<dialog.*<\/dialog>/)![0]);
    for (const part of ["Mbylle vitin 2025: Furra Dardania", "31.12.2025", "−12,50 €", "3400 Fitimi i mbajtur", "Vuloset dhjetori", "vitit 2026",
      "Kjo nuk kthehet mbrapsht"]) expect(dialog).toContain(part);
    close.hasActivity = false;
    expect(text(await screen(YearEndScreen))).toContain("prandaj nuk postohet asnjë regjistrim mbylljeje");
  });

  it("keeps the button closed, with the reason, for another role, an unfinished year and a list with gaps", async () => {
    for (const role of ["accountant", "owner"]) {
      const html = await screen(YearEndScreen, role);
      expect(button(html)).toContain('disabled=""');
      expect(html).toContain(sq["year.close.error.KX006"]);
      expect(html).not.toContain("<dialog");
    }
    close.ready = false;
    expect(await screen(YearEndScreen)).toContain(sq["year.close.notReady"]);
    close.items[0] = { kind: "ended", state: "missing" };
    expect(await screen(YearEndScreen)).toContain("Viti mund të mbyllet nga 01.01.2026.");
  });

  it("leads each missing row to its month, and names the gaps that don't block", async () => {
    close = { ...close, ready: false, warnings: [{ kind: "payroll", months: [2, 5] }], items: [{ kind: "earlierYear", state: "missing", year: 2024 },
      { kind: "months", state: "missing", month: 3 }, { kind: "december", state: "waiting" }, { kind: "decemberSealed", state: "missing", month: 12 },
      { kind: "depreciation", state: "missing", month: 7 }, { kind: "account", state: "missing" }, { kind: "other", state: "missing" }] };
    const shown = text(await screen(YearEndScreen));
    for (const part of ["Viti 2024 nuk është mbyllur", "Shko te mars", "Në pritje", "Shko te dhjetor", "Shko te korrik", "Muaj të vulosur pa paga: shkurt, maj"]) {
      expect(shown).toContain(part);
    }
    // No row may show the name of a key.
    for (const lang of ["sq", "en"] as const) expect(text(await screen(YearEndScreen, "admin", lang))).not.toMatch(/undefined|year\.check/);
  });

  it("shows a closed year read only, with its closing entry", async () => {
    closed = { closedAt: "2026-01-12T23:30:00+00:00", result: BigInt(70000), entryId: "e1" };
    const html = await screen(YearEndScreen);
    expect(button(html)).toBeUndefined();
    for (const part of ["Viti 2025 është mbyllur", "Mbyllur më 13.01.2026", "700,00 €", "Hap regjistrimin e mbylljes"]) expect(text(html)).toContain(part);
    closed.entryId = null;
    expect(text(await screen(YearEndScreen))).toContain("prandaj nuk ka regjistrim mbylljeje");
  });

  it("links the five statements of the mode and the years that have begun", async () => {
    const html = await screen(YearEndScreen);
    for (const kind of STATEMENTS) expect(html).toContain(`href="/business-reports/official?tab=${kind}"`);
    expect(await screen(() => YearEndScreen({ firm: true }))).toContain('href="/reports/official?tab=notes"');
    expect(html).toMatch(/<button[^>]*>2024<\/button>/);
    expect(html).not.toContain("2099");
  });
});

describe("Pasqyrat zyrtare", () => {
  const statement = (tab?: string, reports: "/reports" | "/business-reports" = "/reports", pdf?: string) => () => OfficialStatementsScreen({ reports, tab, pdf });

  it.each([
    ["balance", ["total_assets", "total_liabilities", "total_equity"]], ["income", ["total_revenue", "total_expenses", "profit"]],
    ["cash", ["operating", "investing", "financing", "money"]], ["equity", ["profit", "total_equity"]],
  ] as const)("shows %s with last year beside this year, the pack's figures", async (tab, keys) => {
    const shown = text(await screen(statement(tab)));
    for (const key of keys) {
      const [now, before] = pack.expected[key].map((value) => text(formatMoney(value)));
      expect(shown).toContain(`${now} ${before}`);
    }
  });

  it("shows the notes: the policies and the three tables", async () => {
    const shown = text(await screen(statement("notes")));
    expect(shown).toContain(sq["year.statement.policy.fixed_assets"]);
    for (const title of ["Pajisjet dhe asetet e tjera fikse", "Kërkesat ndaj klientëve", "Detyrimet ndaj furnitorëve", "Fundi 2024", "Fundi 2025"]) expect(shown).toContain(title);
  });

  it("offers the annual PDF of the year's December to every role, and nothing that writes", async () => {
    for (const role of ["owner", "accountant", "admin"]) {
      const html = await screen(statement(undefined, "/reports"), role);
      expect(html).toContain('data-pdf="annual_pack 2025-12 /reports/official"');
      expect(html).not.toContain("<dialog");
      expect(html).not.toContain(sq["year.close.button"]);
    }
    const html = await screen(statement("cash", "/business-reports", "job-1"));
    expect(html).toContain('href="/business-reports/official?tab=notes&amp;pdf=job-1"');
    expect(html).toContain('<p role="status">job-1</p>');
  });

  it("says whether the year is closed, and speaks English too", async () => {
    expect(text(await screen(statement()))).toContain("Viti 2025 është ende i hapur");
    closed = { closedAt: "2026-01-12T10:00:00+00:00", result: BigInt(0), entryId: null };
    expect(text(await screen(statement()))).toContain("Viti 2025 u mbyll më 12.01.2026");
    const english = text(await screen(statement("balance"), "owner", "en"));
    for (const part of [en["year.row.totalAssets"], "1200 Pajisjet EN"]) expect(english).toContain(part);
  });
});
