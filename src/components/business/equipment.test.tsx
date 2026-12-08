// "Pajisjet" (#216): the assets with the month's depreciation, what is left, and the entry.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoney } from "../../lib/money";
import type { AssetAccount, AssetMonth, DepreciationMonth } from "../../modules/assets/queries";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { EquipmentScreen } from "./equipment";

let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let month: DepreciationMonth | null;
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({
  formatDate: (date: string) => date.split("-").reverse().join("."),
  monthName: (t: (key: string) => string, p: { year: number; month: number }) => `${t(`month.${p.month}`)} ${p.year}`,
}));
// I18nProvider refreshes the page when the language changes.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/modules/assets", async () => ({
  ...(await import("../../modules/assets/calc")),
  getDepreciationMonth: async () => month,
  getAssetAccounts: async () => ACCOUNTS,
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias.
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));

const ACCOUNTS: AssetAccount[] = [
  { id: "x1200", code: "1200", nameSq: "Pajisjet", nameEn: "Equipment", type: "asset" },
  { id: "x1290", code: "1290", nameSq: "Amortizimi i akumuluar i pajisjeve", nameEn: "Accumulated depreciation of equipment", type: "asset" },
  { id: "x6300", code: "6300", nameSq: "Amortizimi", nameEn: "Depreciation expense", type: "expense" },
  { id: "x6840", code: "6840", nameSq: "Shpenzime të tjera", nameEn: "Other expenses", type: "expense" },
];
const PERIOD = "11111111-1111-4111-8111-111111111111";
// December 2026 in fixed_assets.test.sql.
const asset = (assetId: string, name: string, purchaseDate: string, cost: string, years: number, monthly: string, thisMonth: string,
  accumulated: string, left: string, firstMonth: string, lastMonth: string, expense = "x6300"): AssetMonth => ({
  assetId, name, purchaseDate, cost, years, monthly, firstMonth, lastMonth, thisMonth, accumulated, left,
  assetAccountId: "x1200", accumulatedAccountId: "x1290", expenseAccountId: expense,
});
const ASSETS = [
  asset("a1", "Furra me dru", "2023-03-01", "18000.00", 10, "150.00", "150.00", "6900.00", "11100.00", "2023-04", "2033-03"),
  asset("a2", "Laptop", "2024-01-10", "1000.00", 3, "27.77", "27.77", "971.95", "28.05", "2024-02", "2027-01", "x6840"),
  asset("a3", "Mikser industrial", "2026-10-19", "1200.00", 5, "20.00", "20.00", "40.00", "1160.00", "2026-11", "2031-10"),
  asset("a4", "Printer", "2026-12-05", "600.00", 3, "16.66", "0.00", "0.00", "600.00", "2027-01", "2029-12"),
];
const decMonth = (over: Partial<DepreciationMonth> = {}): DepreciationMonth => ({
  periodId: PERIOD, year: 2026, month: 12, status: "open", runId: null, entryId: null, assets: ASSETS, total: "197.77", ...over,
});

async function screen(lang: Lang = "sq") {
  const context = { db: {}, company: { id: "company-a" }, role: "admin", period: { id: PERIOD, year: 2026, month: 12, status: month?.status ?? "open" }, periods: [] };
  renderToStaticMarkup(EquipmentScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ,(\d\d)/g, ",$1");
// The thousands space of formatMoney is a no-break space; text() makes it a plain one.
const fm = (v: string) => formatMoney(v).replace(/\s/g, " ");

beforeEach(() => {
  month = decMonth();
});

describe("Pajisjet, an open month", () => {
  it("shows each asset with its month and what is left, from depreciation_preview", async () => {
    const page = text(await screen());
    expect(page).toContain(`Furra me dru nga prill 2023 deri në mars 2033 01.03.2023 ${fm("18000.00")} 10 150,00 150,00 ${fm("11100.00")}`);
    expect(page).toContain(`Laptop nga shkurt 2024 deri në janar 2027 10.01.2024 ${fm("1000.00")} 3 27,77 27,77 28,05`);
    expect(page).toContain(`Mikser industrial nga nëntor 2026 deri në tetor 2031 19.10.2026 ${fm("1200.00")} 5 20,00 20,00 ${fm("1160.00")}`);
    expect(page).toContain("Printer nga janar 2027 deri në dhjetor 2029 05.12.2026 600,00 3 16,66 0,00 600,00");
    expect(page).toContain(`Gjithsej ${fm("20800.00")} 197,77 ${fm("12888.05")}`);
  });

  it("shows the entry, each expense account against the accumulated depreciation, debit equal to credit", async () => {
    const page = text(await screen());
    // "–" is an empty side: debit 170,00 + 27,77 = credit 197,77.
    expect(page).toContain("Në libra Llogaria Debi Kredi 6300 Amortizimi 170,00 – 6840 Shpenzime të tjera 27,77 – 1290 Amortizimi i akumuluar i pajisjeve – 197,77");
  });

  it("explains depreciation and the method, with the years to confirm with ATK", async () => {
    const page = text(await screen());
    expect(page).toContain("Kjo quhet amortizim.");
    expect(page).toContain("nga muaji pas blerjes; muaji i fundit rregullon centët. Vitet e përdorimit janë për t'u konfirmuar me rregullat e ATK-së.");
    expect(page).not.toContain("u regjistrua në libra");
    expect(page).not.toContain("Asnjë pajisje nuk ka amortizim");
  });

  it("has no button that writes: registering and posting come in the next PR", async () => {
    expect(await screen()).not.toContain("<button");
  });
});

describe("Pajisjet, other months", () => {
  it("says a posted month is booked, also once it is sealed", async () => {
    month = decMonth({ runId: "run-1", entryId: "entry-1", status: "sealed" });
    const page = text(await screen());
    expect(page).toContain("Amortizimi i dhjetor 2026 u regjistrua në libra.");
    expect(page).not.toContain("është mbyllur");
  });

  it("says a sealed month that was never posted is sealed", async () => {
    month = decMonth({ status: "sealed" });
    expect(text(await screen())).toContain("Muaji dhjetor 2026 është mbyllur.");
  });

  it("says when no asset has depreciation this month, with no entry", async () => {
    month = decMonth({ assets: [ASSETS[3]], total: "0.00" });
    const page = text(await screen());
    expect(page).toContain("Asnjë pajisje nuk ka amortizim në dhjetor 2026.");
    expect(page).not.toContain("Në libra");
  });

  it("says when there is no asset yet", async () => {
    month = decMonth({ assets: [], total: "0.00" });
    const page = text(await screen());
    expect(page).toContain("Ende nuk keni regjistruar asnjë pajisje.");
    expect(page).not.toContain("Në libra");
    expect(page).not.toContain("Asnjë pajisje nuk ka amortizim");
  });

  it("shows an error when the month can't be read", async () => {
    month = null;
    expect(await screen()).toContain('role="alert"');
  });

  it("speaks English", async () => {
    const page = text(await screen("en"));
    expect(page).toContain("Depreciation, December 2026");
    expect(page).toContain("Mikser industrial from November 2026 to October 2031");
    expect(page).toContain("In the books Account Debit Credit 6300 Depreciation expense 170,00 – 6840 Other expenses 27,77 – 1290 Accumulated depreciation of equipment – 197,77");
  });
});
