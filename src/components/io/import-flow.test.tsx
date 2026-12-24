import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import type { BatchView } from "../../modules/io/types";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";
import { ImportFlow, ImportPreview } from "./import-flow";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The screen calls the server actions and the upload client; neither is needed to draw it.
vi.mock("../../modules/io/actions", () => ({ startImport: vi.fn(), finishUpload: vi.fn(), readImport: vi.fn(), confirmImport: vi.fn(), cancelImport: vi.fn() }));
vi.mock("../../lib/supabase/client", () => ({ createClient: vi.fn() }));
// Vitest runs without a config file, so it doesn't know the "@/" alias that messages.ts uses for the texts.
vi.mock("@/messages/sq.json", async () => ({ default: (await import("../../messages/sq.json")).default }));
vi.mock("@/messages/en.json", async () => ({ default: (await import("../../messages/en.json")).default }));

const draw = (node: React.ReactNode, lang: Lang = "sq") =>
  renderToStaticMarkup(<I18nProvider initialLang={lang}>{node}</I18nProvider>).replaceAll("&#x27;", "'");
const batch = (over: Partial<BatchView> = {}): BatchView => ({
  id: "b1", companyId: "c1", kind: "bank_statement", fileName: "ekstrakti.csv", status: "ready", failureCode: null,
  rows: [{ rowNo: 2, fields: { booking_date: "2026-11-02", description: "Qiraja", amount: "-120.00", balance: "1880.00" } }],
  errors: [],
  summary: { openingBalance: "2000.00", closingBalance: "1880.00", currency: "EUR", iban: null, fromDate: "2026-11-02", toDate: "2026-11-02", lineCount: 1, order: "oldest_first" },
  ...over,
});
const preview = (b: BatchView, lang: Lang = "sq") =>
  draw(<ImportPreview batch={b} reading={false} busy={false} errorLine={null} onConfirm={() => {}} onCancel={() => {}} onAgain={() => {}} />, lang);
const button = (html: string, label: string) => (html.match(/<button[^>]*>[^<]*<\/button>/g) ?? []).find((b) => b.endsWith(`>${label}</button>`)) ?? "";
const disabled = /<button[^>]* disabled=""/;

describe("ImportFlow", () => {
  it("asks for the bank account and a CSV file before it can read", () => {
    const html = draw(<ImportFlow kind="bank_statement" companyId="c1" bankAccounts={[{ id: "a1", label: "ProCredit" }, { id: "a2", label: "TEB" }]} backHref="/business-bank" />);
    expect(html).toContain(sq["io.bankAccount"]);
    expect(html).toContain("ProCredit");
    expect(html).toContain('accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"');
    expect(button(html, sq["io.read"])).toMatch(disabled);
    expect(html).toContain(sq["io.blocked.account"]);
  });

  it("shows the columns a statement needs, a sample and the sample file first (B87)", () => {
    const html = draw(<ImportFlow kind="bank_statement" companyId="c1" bankAccounts={[]} backHref="/business-bank" />, "en");
    expect(html.indexOf(en["io.guide.title"])).toBeLessThan(html.indexOf(en["io.chooseFile"]));
    expect(html).toContain(en["io.guide.requiredCols"]);
    expect(html).toContain("<th scope=\"col\" class=\"px-2 py-1 text-left font-medium\">Gjendja</th>");
    expect(html).toContain("Qiraja dhjetor");
    expect(html).toContain('href="/ekstrakt-shembull.csv" download=""');
  });

  it("shows no statement guide for a chart of accounts", () => {
    const html = draw(<ImportFlow kind="chart_of_accounts" companyId="c1" backHref="/accounts" />);
    expect(html).not.toContain(sq["io.guide.title"]);
  });
});

describe("ImportPreview", () => {
  it("shows the lines, the period and the balances, and lets a clean file be confirmed", () => {
    const html = preview(batch());
    expect(html).toContain("Qiraja");
    expect(html).toContain("02.11.2026");
    expect(html).toContain("−120");
    expect(button(html, sq["io.confirm"])).not.toBe("");
    expect(button(html, sq["io.confirm"])).not.toMatch(disabled);
  });

  it("lists each bad row with a message and its cell, and blocks Konfirmo with the reason", () => {
    const html = preview(batch({ errors: [{ rowNo: 5, code: "bad_date", field: "booking_date", raw: { booking_date: "xx.11.2026" } }] }));
    expect(html).toContain(sq["io.rowError.bad_date"]);
    expect(html).toContain("xx.11.2026");
    expect(button(html, sq["io.confirm"])).toMatch(disabled);
    expect(html).toContain(sq["io.blocked.errors"].replace("{count}", "1"));
  });

  it("blocks Konfirmo for a statement without balances, which confirm_import would refuse", () => {
    const html = preview(batch({ summary: { ...batch().summary!, openingBalance: null, closingBalance: null } }));
    expect(button(html, sq["io.confirm"])).toMatch(disabled);
    expect(html).toContain(sq["io.blocked.noBalance"]);
  });

  it("says why a whole file was refused, also for a code it doesn't know", () => {
    expect(preview(batch({ status: "failed", failureCode: "bad_header", rows: [] }))).toContain(sq["io.refusedCode.bad_header"]);
    expect(preview(batch({ status: "failed", failureCode: "something_new", rows: [] }), "en")).toContain(en["io.refusedCode.other"]);
  });
});
