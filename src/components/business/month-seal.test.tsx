// "Vulos muajin" on Muaji (#178): the checklist, the button and dialog, and the sealed month.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import type { Checklist, MonthClose } from "../../modules/periods/close";
import type { EntryWarnings } from "../../modules/periods/entry-checks";
import type { OpenDraft } from "../../modules/periods/open-drafts";
import { REOPEN_ERROR_KEYS, SEAL_ERROR_KEYS } from "../../modules/periods/errors";
import type { ReopenState } from "../../modules/periods/reopen";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { MonthScreen } from "./month";

// The screen hands its render function to PeriodPage, which reads the session. Here we call it with our own data.
let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let close: MonthClose;
let warnings: EntryWarnings;
let reopen: ReopenState;
let ledgerPurchases = 0;
let yearReady = false;
let drafts: OpenDraft[] = [];
const zero = vi.hoisted(() => BigInt(0));
// The PDF buttons of the VAT books (#353) have their own tests; this one is about the seal.
vi.mock("./pdf-export", () => ({ PdfButton: () => null, PdfStatus: () => null }));
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({ formatDate: (date: string) => date, monthName: () => "tetor 2026" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/periods/start", async (original) => ({ ...(await original<object>()), getFirstRealMonth: async () => "2000-01" }));
vi.mock("../../modules/periods/actions", () => ({ sealMonth: vi.fn(), sealMonthsBeforeStart: vi.fn(), reopenMonth: vi.fn(), approveReopen: vi.fn(), closeYear: vi.fn() }));
vi.mock("../../modules/reports/year-close", () => ({ getYearClose: async (_: unknown, year: number) => ({ year, closed: null, ready: yearReady,
  items: [{ kind: "ended", state: "done" }], warnings: [], result: BigInt(70000), hasActivity: true }) }));
vi.mock("@/modules/periods/close", () => ({ getMonthClose: async () => close }));
vi.mock("../../modules/periods/open-drafts", () => ({ getOpenDrafts: async () => drafts }));
vi.mock("../../modules/ledger", () => ({ rejectDraft: vi.fn(), errorMessageKey: (code: string) => `ledger.error.${code}` }));
vi.mock("../../modules/invoices/draft-actions", () => ({ removeDraftInvoice: vi.fn() }));
vi.mock("@/modules/periods/entry-checks", () => ({ getEntryWarnings: async () => warnings }));
vi.mock("@/modules/periods/reopen", () => ({ getReopenState: async () => reopen }));
vi.mock("@/modules/tenancy/queries", () => ({ getBusinessSession: async () => ({ user: { id: "user-1" } }) }));
vi.mock("../../modules/ledger/rent-queries", () => ({ getRentRows: async () => [], withheldTotal: () => BigInt(0) }));
vi.mock("../../modules/ledger/stock-queries", () => ({ getStockMonth: async () => null, needsCount: () => false }));
vi.mock("../../modules/quarter/queries", () => ({ getTaxStatus: async () => ({ small: false, legalForm: "company" }) }));
vi.mock("@/modules/invoices/queries", () => ({ getVatDue: async () => ({ amount: zero, result: zero, creditBefore: zero, creditLeft: zero, waitsFor: null, dueDate: "2026-11-20" }), getInvoices: async () => [] }));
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
  vatRequired: false, vatFiled: false, bankOk: true, bankIssues: [], bankCompared: true, bankOpenLines: 0,
  payrollRequired: false, payrollPosted: false, depreciationRequired: false, depreciationPosted: false, ready: true, ...over });

async function screen(role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq", month = 10) {
  const context = { db: {}, company: { id: "company-a", vat_registered: true }, role,
    period: { id: "11111111-1111-4111-8111-111111111111", year: 2026, month, status: close.status },
    periods: [{ id: "p9", year: 2026, month: 9, status: "open" }, { id: "p8", year: 2026, month: 8, status: "open" }] };
  renderToStaticMarkup(MonthScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const button = (html: string, label: string) => html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];

beforeEach(() => {
  close = { status: "open", checklist: checklist() }; ledgerPurchases = 0; yearReady = false; drafts = [];
  warnings = { afterHours: [], round: [] }; reopen = { kind: "hidden" };
});

describe("Muaji, an open month", () => {
  it("says neutrally that no statement was imported, never that the banks are in order (#237)", async () => {
    expect(await screen()).toContain(sq["period.close.bank.done"]);
    close = { status: "open", checklist: checklist({ bankCompared: false }) };
    const html = await screen();
    expect(html).toContain(sq["period.close.bank.none"]);
    expect(html).toContain(sq["period.close.bank.noneTag"]);
    expect(html).not.toContain(sq["period.close.bank.done"]);
  });

  it("counts the bank movements nothing explains yet, with the way to them, and still offers the seal (#330)", async () => {
    close = { status: "open", checklist: checklist({ bankOpenLines: 5 }) };
    const html = await screen();
    expect(html).toContain(translate("sq", "period.close.bank.lines", { count: 5 }));
    expect(html).toContain('href="/business-bank"');
    expect(html).not.toContain(sq["period.close.bank.done"]);
    expect(button(html, sq["period.seal.button"])).not.toContain("disabled=");
  });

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
    const { reasonMissing } = await import("./reason-dialog");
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
    drafts = [{ id: "d1", kind: "entry", date: "2026-10-05", text: "Rryma e muajit", amount: BigInt(11800) }];
    const html = await screen();
    expect(button(html, sq["period.seal.button"])).toContain('disabled=""');
    expect(html).toContain(sq["period.seal.notReady"]);
    expect(html).toContain("Drafte regjistrimesh ende të hapura: 2");
    expect(html).toContain("Fatura ende në draft: 1");
    expect(html).toContain("Muaj të mëparshëm ende të hapur: 9");
    expect(html).toContain("debi 1 180,00 €, kredi 1 000,00 €");
    expect(html).toContain(sq["period.close.chain.open"]);
    // "Rregullo" leads to the list of the open drafts, each with its date, text, amount and "Hiqe" (#388).
    expect(html).toContain('href="#open-drafts"');
    expect(html).toContain('id="open-drafts"');
    for (const text of ["Rryma e muajit", "05.10.2026", "118,00 €", sq["period.drafts.kind.entry"], "Hiqe: Rryma e muajit"]) expect(html).toContain(text);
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

  it("asks for the payroll and the depreciation only of a month that has them, each with its page", async () => {
    const none = await screen();
    for (const key of ["payroll", "depreciation"] as const) for (const state of ["done", "open"] as const) expect(none).not.toContain(sq[`period.close.${key}.${state}`]);
    close = { status: "open", checklist: checklist({ payrollRequired: true, depreciationRequired: true, depreciationPosted: true, ready: false }) };
    const html = await screen();
    expect(html).toContain(sq["period.close.payroll.open"]);
    expect(html).toContain('href="/salaries"');
    expect(html).toContain(sq["period.close.depreciation.done"]);
    expect(html).not.toContain('href="/equipment"');
    close = { status: "open", checklist: checklist({ payrollRequired: true, payrollPosted: true, depreciationRequired: true, ready: false }) };
    const en_ = await screen("accountant", "en");
    expect(en_).toContain("The month&#x27;s payroll is posted");
    expect(en_).toContain("The month&#x27;s depreciation isn&#x27;t posted yet.");
    expect(en_).toContain('href="/equipment"');
  });

  it("leaves December to the year close, even when its list is ready", async () => {
    const accountant = await screen("accountant", "sq", 12);
    expect(button(accountant, sq["period.seal.button"])).toContain('disabled=""');
    expect(accountant).toContain("Dhjetori vuloset bashkë me vitin");
    expect(accountant).not.toContain("<dialog");
    // The admin closes the year from here (#238), once year_close_check has nothing left.
    let html = await screen("admin", "sq", 12);
    expect(button(html, sq["period.seal.button"])).toBeUndefined();
    expect(button(html, sq["year.close.button"])).toContain('disabled=""');
    expect(html).toContain(sq["year.close.notReady"]);
    expect(html).toContain('href="/year-end"');
    yearReady = true;
    html = await screen("admin", "sq", 12);
    expect(button(html, sq["year.close.button"])).not.toContain("disabled=");
    expect(html).toContain("<dialog");
    expect(await screen("owner", "sq", 12)).toContain(sq["period.seal.noRole"]);
    expect(await screen("admin", "sq", 11)).toContain("<dialog");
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

  it("warns about entries outside working hours and round amounts, links each, and never blocks the seal (#352)", async () => {
    let html = await screen();
    expect(html).toContain(sq["period.warn.afterHours.none"]);
    expect(html).toContain("Nga 1 000,00 € e lart, kur totali është shumëfish i 500,00 €.");
    expect(html).not.toContain(sq["period.warn.help"]);
    warnings = { afterHours: Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, entryNo: `RK-2026-000${i}` })),
      round: [{ id: "r1", entryNo: "RK-2026-0009", amount: "2000.00" }] };
    html = await screen();
    expect(html).toContain("Regjistrime të postuara jashtë orarit të punës: 7");
    expect(html).toContain("Orari: nga e hëna deri të shtunën, ora 7:00–20:00.");
    expect(html.match(/href="\/journal#entry-n\d"/g)).toHaveLength(5);
    expect(html).toContain("dhe 2 të tjera te Regjistrimet");
    expect(html).toMatch(/href="\/journal#entry-r1"[^>]*>RK-2026-0009 \(2 000,00 €\)/);
    expect(html).toContain(sq["period.warn.help"]);
    expect(button(html, sq["period.seal.button"])).not.toContain("disabled=");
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
    expect(html).not.toContain(sq["period.reopen.button"]);
    expect(html).not.toContain(sq["period.warn.afterHours.none"]);
  });

  describe("reopening it (#352)", () => {
    const label = sq["period.reopen.button"];
    beforeEach(() => { close = { status: "sealed", sealedAt: "2026-11-29T23:30:00+00:00", reason: "TVSH u dorëzua", monthHash: null }; });

    it("offers the admin a dialog with a required reason, and says when the accountant must approve", async () => {
      reopen = { kind: "admin", needsApproval: false, laterSealed: null };
      let html = await screen();
      expect(button(html, label)).not.toContain("disabled=");
      expect(html).toContain("Rihap tetor 2026");
      expect(html.match(/<input[^>]*name="reason"[^>]*>/)?.[0]).toContain('required=""');
      expect(button(html, sq["period.reopen.confirm"])).toBeTruthy();
      expect(html).not.toContain(sq["period.reopen.needsApproval"]);
      reopen = { ...reopen, needsApproval: true };
      html = await screen();
      expect(html).toContain(sq["period.reopen.needsApproval"]);
      expect(button(html, sq["period.reopen.request"])).toBeTruthy();
    });

    it("disables it and says which month opens first when a later one is sealed", async () => {
      reopen = { kind: "admin", needsApproval: false, laterSealed: { id: "p11", year: 2026, month: 11, status: "sealed" } };
      const html = await screen();
      expect(button(html, label)).toContain('disabled=""');
      expect(html).toContain("Rihapet vetëm muaji i fundit i vulosur: tetor 2026.");
      expect(html).not.toContain("<dialog");
    });

    it("shows the admin that the request waits, and the accountant the approval", async () => {
      reopen = { kind: "waiting", reason: "Mungon një faturë" };
      let html = await screen();
      expect(html).toContain("pret miratimin e kontabilistit");
      expect(button(html, label)).toBeUndefined();
      reopen = { kind: "approve", requestId: "r1", reason: "Mungon një faturë" };
      html = await screen("accountant");
      expect(html).toContain("Arsyeja: Mungon një faturë");
      expect(button(html, sq["period.reopen.approve"])).toBeTruthy();
    });
  });
});

describe("the texts", () => {
  it("have a message in both languages for every error of the seal and the reopen, and for KX016 and KX017", () => {
    for (const key of [...Object.values(SEAL_ERROR_KEYS), ...Object.values(REOPEN_ERROR_KEYS), "errors.KX016", "errors.KX017"]) {
      for (const messages of [sq, en] as Record<string, string>[]) expect(messages[key], key).toBeTruthy();
    }
  });
});
