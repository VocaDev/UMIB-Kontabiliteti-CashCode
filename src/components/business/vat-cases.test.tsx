// "TVSH: raste të veçanta" (#217): the month's booked cases, and who books them.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoney } from "../../lib/money";
import type { VatCaseRow } from "../../modules/vat-cases/queries";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { VatCasesScreen } from "./vat-cases";

let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let cases: VatCaseRow[];
const asked: unknown[][] = [];
const accountsAsked: unknown[][] = [];
const flows: Record<string, unknown>[] = [];
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({
  formatDate: (date: string) => date.split("-").reverse().join("."),
  monthName: (t: (key: string) => string, p: { year: number; month: number }) => `${t(`month.${p.month}`)} ${p.year}`,
}));
// I18nProvider refreshes the page when the language changes.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/modules/vat-cases", () => ({
  listVatCases: async (...args: unknown[]) => (asked.push(args), cases),
  getCaseAccounts: async (...args: unknown[]) => (accountsAsked.push(args), [{ id: "x6830", code: "6830" }]),
}));
// The questions and forms have their own tests; here only who sees them, and with what.
vi.mock("./vat-cases-flow", () => ({
  VatCaseFlow: (props: Record<string, unknown>) => (flows.push(props), <p>the questions</p>),
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias.
vi.mock("@/components/ui", () => import("../ui"));

const PERIOD = "11111111-1111-4111-8111-111111111111";
// October 2026 in post_vat_case.test.sql.
const OCTOBER: VatCaseRow[] = [
  { entryId: "e1", entryNo: "RK-2026-0001", entryDate: "2026-10-15", kind: "reverse_charge", documentNo: "FB-2026-10",
    partnerName: "Meta Platforms Ireland", base: "1000.00", vat: "180.00" },
  { entryId: "e2", entryNo: "RK-2026-0002", entryDate: "2026-10-20", kind: "import", documentNo: "2026/MIT/04417",
    partnerName: "Hefe GmbH", base: "1850.00", vat: "333.00" },
  { entryId: "e3", entryNo: "RK-2026-0003", entryDate: "2026-10-25", kind: "exempt", documentNo: "F-2026-031",
    partnerName: "Alba Market", base: "500.00", vat: "0.00" },
];

async function screen({ lang = "sq" as Lang, role = "admin", registered = true } = {}) {
  const context = {
    db: { tag: "db" }, company: { id: "company-a", name: "Furra Dardania", vat_registered: registered }, role,
    period: { id: PERIOD, year: 2026, month: 10, status: "open" }, periods: [],
  };
  renderToStaticMarkup(VatCasesScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ,(\d\d)/g, ",$1");
// The thousands space of formatMoney is a no-break space; text() makes it a plain one.
const fm = (v: string) => formatMoney(v).replace(/\s/g, " ");

beforeEach(() => {
  cases = OCTOBER;
  asked.length = 0;
  accountsAsked.length = 0;
  flows.length = 0;
});

describe("TVSH: raste të veçanta", () => {
  it("lists the month's cases with the document, the partner, the kind, the amount and the VAT", async () => {
    const page = text(await screen());
    expect(asked).toEqual([[{ tag: "db" }, "company-a", PERIOD]]);
    expect(page).toContain("Rastet e tetor 2026 3");
    expect(page).toContain(`15.10.2026 FB-2026-10 · Meta Platforms Ireland RK-2026-0001 · 15.10.2026 · Shërbim nga jashtë Shërbim nga jashtë ${fm("1000.00")} 180,00`);
    expect(page).toContain(`20.10.2026 2026/MIT/04417 · Hefe GmbH RK-2026-0002 · 20.10.2026 · Import Import ${fm("1850.00")} 333,00`);
    expect(page).toContain("25.10.2026 F-2026-031 · Alba Market RK-2026-0003 · 25.10.2026 · Shitje pa TVSH Shitje pa TVSH 500,00 0,00");
  });

  it("explains the page and how the rule is picked", async () => {
    const page = text(await screen());
    expect(page).toContain("Blerjet nga jashtë dhe shitjet pa TVSH. Ju përgjigjeni me fjalë të thjeshta, Kontix zgjedh rregullën.");
    expect(page).toContain("Norma e TVSH-së merret nga cilësimet e Kontix për datën e dokumentit.");
    expect(page).toContain("Kontix nuk hamendëson: ju thotë të pyesni kontabilistin.");
  });

  it("says when the month has no case", async () => {
    cases = [];
    const page = text(await screen());
    expect(page).toContain("Asnjë rast i veçantë në tetor 2026.");
    expect(page).not.toContain("<table");
  });

  it("asks the admin and the accountant the questions, with the company's accounts and the month's first day", async () => {
    for (const role of ["admin", "accountant"]) {
      flows.length = 0;
      expect(text(await screen({ role }))).toContain("the questions");
      expect(flows).toEqual([{ companyId: "company-a", accounts: [{ id: "x6830", code: "6830" }], firstDay: "2026-10-01" }]);
    }
    expect(accountsAsked).toEqual([[{ tag: "db" }, "company-a"], [{ tag: "db" }, "company-a"]]);
  });

  it("tells the owner who books the cases", async () => {
    const page = text(await screen({ role: "owner" }));
    expect(page).toContain("Këto raste i regjistron administratori ose kontabilisti.");
    expect(page).toContain("FB-2026-10");
    expect(page).not.toContain("the questions");
    expect(accountsAsked).toEqual([]);
    expect(text(await screen())).not.toContain("Këto raste i regjistron");
  });

  it("sends a company that isn't VAT-registered to its accountant", async () => {
    const page = text(await screen({ registered: false }));
    expect(page).toContain("Furra Dardania nuk është në TVSH, ndaj këto rregulla nuk vlejnë njësoj. Pyetni kontabilistin.");
    expect(page).not.toContain("Këto raste i regjistron");
    expect(page).not.toContain("the questions");
    expect(accountsAsked).toEqual([]);
    expect(text(await screen())).not.toContain("nuk është në TVSH");
  });

  it("speaks English", async () => {
    const page = text(await screen({ lang: "en" }));
    expect(page).toContain("Cases of October 2026 3");
    expect(page).toContain("FB-2026-10 · Meta Platforms Ireland");
    expect(page).toContain("Service from abroad");
    expect(page).toContain("Sale without VAT");
    expect(page).toContain("When the rule isn't clear, Kontix doesn't guess");
  });
});
