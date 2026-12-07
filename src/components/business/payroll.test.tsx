// "Pagat" (#215): the month's salaries, what is paid, the entry and the employees.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { formatMoney } from "../../lib/money";
import type { PayrollRateRow } from "../../modules/payroll/calc";
import type { Employee, PayrollMonth } from "../../modules/payroll/queries";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { PayrollScreen } from "./payroll";

let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let month: PayrollMonth | null;
let employees: Employee[];
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({ formatDate: (date: string) => date.split("-").reverse().join("."), monthName: () => "tetor 2026" }));
// I18nProvider refreshes the page when the language changes.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/modules/payroll", async () => ({
  ...(await import("../../modules/payroll/calc")),
  getPayrollMonth: async () => month,
  listEmployees: async () => employees,
  getPayrollRates: async () => RATES,
  getPayrollAccounts: async () => [{ code: "6100", nameSq: "Pagat bruto", nameEn: "Gross salaries" }],
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias.
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));

const RATES: PayrollRateRow[] = [
  { kind: "pension_employee", valid_from: "2026-01-01", valid_to: null, from_amount: null, rate: "5.000", amount: null },
  { kind: "pension_employer", valid_from: "2026-01-01", valid_to: null, from_amount: null, rate: "5.000", amount: null },
  ...[["0.00", "0.000"], ["250.00", "8.000"], ["450.00", "10.000"]].map(([from, rate]) => (
    { kind: "wage_tax" as const, valid_from: "2026-01-01", valid_to: null, from_amount: from, rate, amount: null })),
  { kind: "minimum_wage", valid_from: "2026-07-01", valid_to: null, from_amount: null, rate: null, amount: "500.00" },
];
const PERIOD = "11111111-1111-4111-8111-111111111111";
const arta = { employeeId: "e1", name: "Arta", gross: "800.00", employeePension: "40.00", wageTax: "47.00", net: "713.00", employerPension: "40.00", belowMinimum: false };
const besa = { employeeId: "e2", name: "Besa", gross: "450.00", employeePension: "22.50", wageTax: "14.20", net: "413.30", employerPension: "22.50", belowMinimum: true };
const openMonth = (over: Partial<PayrollMonth> = {}): PayrollMonth => ({
  periodId: PERIOD, year: 2026, month: 10, status: "open", runId: null, entryId: null, minimumWage: "500.00",
  people: [arta, besa],
  totals: { gross: "1250.00", employeePension: "62.50", wageTax: "61.20", net: "1126.30", employerPension: "62.50" },
  payments: [{ kind: "wm", amount: "61.20", due: "2026-11-15" }, { kind: "cm", amount: "125.00", due: "2026-11-15" }, { kind: "net", amount: "1126.30", due: null }],
  ...over,
});

async function screen(role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq") {
  const context = { db: {}, company: { id: "company-a" }, role, period: { id: PERIOD, year: 2026, month: 10, status: month?.status ?? "open" }, periods: [] };
  renderToStaticMarkup(PayrollScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ,(\d\d)/g, ",$1");
// The thousands space of formatMoney is a no-break space; text() makes it a plain one.
const fm = (v: string) => formatMoney(v).replace(/\s/g, " ");

beforeEach(() => {
  month = openMonth();
  employees = [{ id: "e1", name: "Arta", gross: "800.00", startDate: "2026-01-05", endDate: null },
    { id: "e3", name: "Dren", gross: "600.00", startDate: "2026-02-01", endDate: "2026-09-30" }];
});

describe("Pagat, an open month", () => {
  it("shows each person's amounts and the totals, from payroll_preview", async () => {
    const page = text(await screen());
    for (const v of ["800,00", "40,00", "47,00", "713,00", "450,00", "22,50", "14,20", "413,30", fm("1250.00"), "62,50", "61,20", fm("1126.30")]) {
      expect(page).toContain(v);
    }
    expect(page).toContain("Nën pagën minimale (500,00 €)");
    expect(page).toContain("Pensioni: 5 % nga punonjësi dhe 5 % nga punëdhënësi");
    expect(page).toContain("0 % mbi 0,00 €, 8 % mbi 250,00 €, 10 % mbi 450,00 €");
  });

  it("shows what is paid and when, and the entry with debit equal to credit", async () => {
    const page = text(await screen());
    expect(page).toMatch(/Tatimi në pagë, te ATK \(WM\) deri më 15\.11\.2026 61,20 €/);
    expect(page).toMatch(/te ATK \(CM\) deri më 15\.11\.2026 125,00 €/);
    expect(page).toContain(`Kostoja e plotë e pagave ${fm("1312.50")} €`);
    // Debit 1 250,00 + 62,50 = credit 1 126,30 + 61,20 + 125,00 = 1 312,50. "–" is an empty side.
    expect(page).toContain(`Debi Kredi 6100 Pagat bruto ${fm("1250.00")} – 6110 62,50 – 4110 – ${fm("1126.30")} 4210 – 61,20 4310 – 125,00 `);
  });

  it("lists every employee, with the end date of someone who left", async () => {
    const page = text(await screen());
    expect(page).toContain("Arta 800,00 € · nga 05.01.2026");
    expect(page).toContain("Dren 600,00 € · nga 01.02.2026 deri më 30.09.2026");
  });

  it("only reads: every role sees the same page, with no button that writes", async () => {
    for (const role of ["admin", "accountant", "owner"] as const) {
      expect(await screen(role)).not.toContain("<button");
    }
  });
});

describe("Pagat, other months", () => {
  it("a posted month says so", async () => {
    month = openMonth({ runId: "run-1", entryId: "entry-1" });
    expect(text(await screen())).toContain("Pagat e tetor 2026 u regjistruan në libra.");
  });

  it("a sealed month that was never posted says it is sealed", async () => {
    month = openMonth({ status: "sealed" });
    expect(text(await screen())).toContain("Muaji tetor 2026 është mbyllur.");
  });

  it("nobody to pay: a plain sentence, and no payments or entry", async () => {
    month = openMonth({ people: [], totals: { gross: "0.00", employeePension: "0.00", wageTax: "0.00", net: "0.00", employerPension: "0.00" } });
    const html = await screen();
    expect(text(html)).toContain("Askush nuk punon në tetor 2026.");
    expect(html).not.toContain(sq["payroll.pay.title"]);
    expect(html).not.toContain(sq["payroll.books"]);
  });

  it("an error reading the month shows a message, not an empty page", async () => {
    month = null;
    expect(text(await screen())).toContain(sq["data.error"]);
  });
});

it("speaks English when the user chose it", async () => {
  const page = text(await screen("admin", "en"));
  expect(page).toContain(en["payroll.pay.title"]);
  expect(page).toContain("6100 Gross salaries");
});
