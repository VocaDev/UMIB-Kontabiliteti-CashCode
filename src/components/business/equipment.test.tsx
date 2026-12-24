// "Pajisjet" (#216): the assets with the month's depreciation, what is left, and the entry.
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { formatMoney } from "../../lib/money";
import type { AssetAccount, AssetMonth, DepreciationMonth } from "../../modules/assets/queries";
import { I18nProvider } from "../shell/i18n";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { EquipmentScreen } from "./equipment";
import { assetChangeInput, disposalInput, newAssetInput } from "./equipment-forms";

let render: (context: unknown, i18n: unknown) => Promise<ReactNode>;
let month: DepreciationMonth | null;
let unlisted: string | null = null;
vi.mock("./data-page", () => ({ PeriodPage: (props: { render: typeof render }) => { render = props.render; return null; } }));
vi.mock("./i18n", () => ({
  formatDate: (date: string) => date.split("-").reverse().join("."),
  monthName: (t: (key: string) => string, p: { year: number; month: number }) => `${t(`month.${p.month}`)} ${p.year}`,
}));
// I18nProvider refreshes the page when the language changes.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../modules/assets/actions", () => ({ addAsset: vi.fn(), updateAsset: vi.fn(), disposeAsset: vi.fn(), postDepreciation: vi.fn() }));
vi.mock("@/modules/assets", async () => ({
  ...(await import("../../modules/assets/calc")),
  getDepreciationMonth: async () => month,
  getAssetAccounts: async () => ACCOUNTS,
  getUnlistedEquipment: async () => unlisted,
}));
// Vitest runs without a config file, so it doesn't know the "@/" alias.
vi.mock("@/components/ui", () => import("../ui"));
vi.mock("@/lib/money", () => import("../../lib/money"));

const ACCOUNTS: AssetAccount[] = [
  { id: "x1200", code: "1200", nameSq: "Pajisjet", nameEn: "Equipment", type: "asset" },
  { id: "x1290", code: "1290", nameSq: "Amortizimi i akumuluar i pajisjeve", nameEn: "Accumulated depreciation of equipment", type: "asset" },
  { id: "x6300", code: "6300", nameSq: "Amortizimi", nameEn: "Depreciation expense", type: "expense" },
  { id: "x6840", code: "6840", nameSq: "Shpenzime të tjera", nameEn: "Other expenses", type: "expense" },
  { id: "x2430", code: "2430", nameSq: "Të arkëtueshme të tjera", nameEn: "Other receivables", type: "money" },
  { id: "x2650", code: "2650", nameSq: "Arka", nameEn: "Cash on hand", type: "money" },
];
const PERIOD = "11111111-1111-4111-8111-111111111111";
// December 2026 in fixed_assets.test.sql.
const asset = (assetId: string, name: string, purchaseDate: string, cost: string, years: number, monthly: string, thisMonth: string,
  accumulated: string, left: string, firstMonth: string, lastMonth: string, expense = "x6300"): AssetMonth => ({
  assetId, name, purchaseDate, cost, years, monthly, firstMonth, lastMonth, thisMonth, accumulated, left,
  assetAccountId: "x1200", accumulatedAccountId: "x1290", expenseAccountId: expense, bookValue: left, disposal: null, disposedOn: null,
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

async function screen(role: "admin" | "accountant" | "owner" = "admin", lang: Lang = "sq", vatRegistered = false) {
  const context = { db: {}, company: { id: "company-a", vat_registered: vatRegistered }, role, period: { id: PERIOD, year: 2026, month: 12, status: month?.status ?? "open" }, periods: [] };
  renderToStaticMarkup(EquipmentScreen());
  const body = await render(context, { lang, t: (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars) });
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>{body}</I18nProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ,(\d\d)/g, ",$1");
// The thousands space of formatMoney is a no-break space; text() makes it a plain one.
const fm = (v: string) => formatMoney(v).replace(/\s/g, " ");
const button = (html: string, label: string) => html.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0];
const POST = "Regjistro amortizimin e dhjetor 2026";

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

  it("explains depreciation and the method", async () => {
    const page = text(await screen());
    expect(page).toContain("Kjo quhet amortizim.");
    expect(page).toContain("nga muaji pas blerjes; muaji i fundit rregullon centët.");
    expect(page).not.toContain("u regjistrua në libra");
    expect(page).not.toContain("Asnjë pajisje nuk ka amortizim");
  });

  it("says how much equipment is in the books but not on the list, and nothing when all of it is", async () => {
    expect(text(await screen())).not.toContain("nuk janë në këtë listë");
    unlisted = "593.22";
    expect(text(await screen())).toContain("Në libra ka edhe 593,22 € pajisje që nuk janë në këtë listë.");
    unlisted = null;
  });

  it("asks the owner one account, and keeps the two of depreciation folded, each list with only what fits", async () => {
    const html = await screen();
    const list = (name: string) => [...(new RegExp(`<select[^>]*name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1] ?? "").matchAll(/value="([^"]*)"/g)].map((m) => m[1]);
    expect(list("assetAccountId")).toEqual(["x1200"]);
    expect(list("accumulatedAccountId")).toEqual(["x1290"]);
    expect(html.indexOf("Llogaritë e amortizimit")).toBeLessThan(html.indexOf('name="accumulatedAccountId"'));
    expect(html).not.toContain("<details open");
  });

  it("lets the admin and the accountant post the month, register and change assets", async () => {
    for (const role of ["admin", "accountant"] as const) {
      const html = await screen(role);
      expect(button(html, POST)).not.toContain("disabled=");
      expect(text(html)).toContain("Kontix bën një regjistrim në libra për 3 pajisje, amortizim gjithsej 197,77 €.");
      expect(button(html, sq["assets.add"])).toBeDefined();
      for (const name of ["Furra me dru", "Laptop", "Mikser industrial", "Printer"]) expect(html).toContain(`aria-label="Ndrysho ${name}"`);
    }
  });

  it("the owner reads but writes nothing", async () => {
    const html = await screen("owner");
    expect(button(html, POST)).toContain("disabled=");
    expect(text(html)).toContain(sq["assets.error.notAllowed"]);
    expect(button(html, sq["assets.add"])).toBeUndefined();
    expect(html).not.toContain("Ndrysho Laptop");
  });

  it("the edit dialog starts from the asset and shows its plan, the same as the database", async () => {
    const html = await screen();
    expect(html).toMatch(/<input type="hidden" name="cost" value="1000.00"\/>/);
    expect(html).toMatch(/name="purchaseDate"[^>]*value="2024-01-10"/);
    expect(html).toMatch(/name="years"[^>]*value="3"/);
    expect(text(html)).toContain("27,77 € çdo muaj për 36 muaj, nga shkurt 2024 deri në janar 2027. Muaji i fundit rregullon centët: 28,05 €.");
    expect(text(html)).toContain("20,00 € çdo muaj për 60 muaj, nga nëntor 2026 deri në tetor 2031.");
    // The laptop's expense account is 6840, not the default 6300.
    expect(html).toMatch(/<input type="hidden" name="id" value="a2"\/>(?:(?!name="id")[\s\S])*name="expenseAccountId"(?:(?!<\/select>)[\s\S])*<option value="x6840" selected="">/);
  });

  it("a new asset starts on the first day of the month on screen, with 1200, 1290 and 6300", async () => {
    const html = await screen();
    const form = html.slice(html.indexOf('name="companyId"'), html.indexOf('name="id"'));
    expect(form).toMatch(/name="purchaseDate"[^>]*value="2026-12-01"/);
    expect(form).toMatch(/name="years"[^>]*value="5"/);
    expect(form).toMatch(/name="assetAccountId"(?:(?!<\/select>)[\s\S])*<option value="x1200" selected="">/);
    expect(form).toMatch(/name="accumulatedAccountId"(?:(?!<\/select>)[\s\S])*<option value="x1290" selected="">/);
    expect(form).toMatch(/name="expenseAccountId"(?:(?!<\/select>)[\s\S])*<option value="x6300" selected="">/);
    // Expense accounts only for the expense, asset accounts only for the asset.
    expect(form).not.toMatch(/name="expenseAccountId"(?:(?!<\/select>)[\s\S])*value="x1200"/);
    expect(form).not.toMatch(/name="assetAccountId"(?:(?!<\/select>)[\s\S])*value="x6300"/);
  });

  it("the dialogs send the company, or the asset, with what was typed", async () => {
    const html = await screen();
    expect(html).toContain('<input type="hidden" name="companyId" value="company-a"/>');
    for (const id of ["a1", "a2", "a3", "a4"]) expect(html).toContain(`<input type="hidden" name="id" value="${id}"/>`);
    const typed = { name: "Mikser", purchaseDate: "2026-10-19", cost: "1200.00", years: "5", assetAccountId: "x1200",
      accumulatedAccountId: "x1290", expenseAccountId: "x6300" };
    const data = new FormData();
    for (const [k, v] of Object.entries({ companyId: "company-a", id: "a3", ...typed })) data.set(k, v);
    expect(newAssetInput(data)).toEqual({ companyId: "company-a", ...typed });
    expect(assetChangeInput(data)).toEqual({ id: "a3", ...typed });
  });
});

describe("Pajisjet, an asset sold or scrapped (#233)", () => {
  const SELL = (name: string) => `aria-label="Shit ose nxirr nga përdorimi ${name}"`;

  it("offers the sale to the admin and the accountant, in an open month only", async () => {
    for (const role of ["admin", "accountant"] as const) expect(await screen(role)).toContain(SELL("Laptop"));
    expect(await screen("owner")).not.toContain(SELL("Laptop"));
    month = decMonth({ status: "sealed" });
    expect(await screen()).not.toContain(SELL("Laptop"));
  });

  it("the dialog starts on the month's last day, with 2430, and says what is left in the books", async () => {
    month = decMonth({ assets: [{ ...ASSETS[2], bookValue: "1180.00" }] });
    const html = await screen();
    expect(html).toMatch(/min="2026-12-01" max="2026-12-31"[^>]*value="2026-12-31"/);
    expect(html).toMatch(/name="accountId"(?:(?!<\/select>)[\s\S])*<option value="x2430" selected="">/);
    // Only where money goes, and not offered for the asset itself.
    expect(html).not.toMatch(/name="accountId"(?:(?!<\/select>)[\s\S])*value="x1200"/);
    expect(html).not.toMatch(/name="assetAccountId"(?:(?!<\/select>)[\s\S])*value="x2650"/);
    // The books' 1 180.00, not the plan's 1 160.00: December isn't posted yet.
    expect(text(html)).toContain(`Vlera e mbetur në libra: ${fm("1180.00")} €.`);
  });

  it("shows what left this month with its result, out of the cost and of what is left", async () => {
    const gone = (i: number, proceeds: string, result: string) =>
      ({ ...ASSETS[i], disposal: { date: "2026-12-31", proceeds, result }, disposedOn: "2026-12-31" });
    month = decMonth({ assets: [gone(0, "0.00", "-11100.00"), gone(1, "28.05", "0.00"), gone(2, "1300.00", "140.00"), ASSETS[3]], runId: "r", entryId: "e" });
    const html = await screen();
    const page = text(html);
    expect(page).toContain(`Mikser industrial Shitur më 31.12.2026 për ${fm("1300.00")} €, fitim 140,00 € 19.10.2026 – 5 – 20,00 –`);
    expect(page).toContain(`Furra me dru Nxjerrë nga përdorimi më 31.12.2026, humbje ${fm("11100.00")} €`);
    expect(page).toContain("Laptop Shitur më 31.12.2026 për 28,05 €, pa fitim dhe pa humbje");
    expect(page).toContain("Gjithsej 600,00 197,77 600,00");
    expect(html).not.toContain(SELL("Laptop"));
    expect(html).not.toContain("Ndrysho Laptop");
    expect(text(await screen("admin", "en"))).toContain(`Sold on 31.12.2026 for ${fm("1300.00")} €, gain 140,00 €`);
  });

  it("an asset sold in a later month is held on this one: its cost counts, but it can't be changed or sold again", async () => {
    month = decMonth({ assets: [{ ...ASSETS[1], disposedOn: "2027-01-15" }, ASSETS[3]] });
    const html = await screen();
    const page = text(html);
    expect(page).not.toContain("Shitur më");
    expect(page).toContain(`Gjithsej ${fm("1600.00")}`);
    expect(html).not.toContain(SELL("Laptop"));
    expect(html).not.toContain("Ndrysho Laptop");
    expect(html).toContain("Ndrysho Printer");
  });

  it("tells a VAT-registered company to sell through an invoice and scrap the asset here", async () => {
    month = decMonth({ assets: [ASSETS[2]] });
    const note = "Lëshoni faturën te Shitjet, te &quot;Çka shite?&quot; me Të ardhura të tjera (7090), pastaj nxirreni pajisjen këtu me çmim 0.";
    expect(text(await screen("admin", "sq", true))).toContain(note);
    expect(text(await screen("admin", "sq", false))).not.toContain("7090");
    expect(text(await screen("admin", "en", true))).toContain("choosing Other income (7090) under &quot;What did you sell?&quot;");
  });

  it("the dialog sends the asset, the date, the price and the account", () => {
    const sent = { assetId: "a3", date: "2026-12-31", proceeds: "1100.00", accountId: "x2430" };
    const data = new FormData();
    for (const [k, v] of Object.entries(sent)) data.set(k, v);
    expect(disposalInput(data)).toEqual(sent);
  });
});

describe("Pajisjet, other months", () => {
  it("says a posted month is booked, also once it is sealed, with no post button", async () => {
    month = decMonth({ runId: "run-1", entryId: "entry-1", status: "sealed" });
    const html = await screen();
    expect(button(html, POST)).toBeUndefined();
    const page = text(html);
    expect(page).toContain("Amortizimi i dhjetor 2026 u regjistrua në libra.");
    expect(page).not.toContain("është mbyllur");
  });

  it("says a sealed month that was never posted is sealed", async () => {
    month = decMonth({ status: "sealed" });
    const html = await screen();
    expect(text(html)).toContain("Muaji dhjetor 2026 është mbyllur.");
    expect(button(html, POST)).toContain("disabled=");
    expect(text(html)).toContain(sq["assets.error.sealed"]);
  });

  it("says when no asset has depreciation this month, with no entry", async () => {
    month = decMonth({ assets: [ASSETS[3]], total: "0.00" });
    const html = await screen();
    expect(button(html, POST)).toContain("disabled=");
    const page = text(html);
    expect(page).toContain("Asnjë pajisje nuk ka amortizim në dhjetor 2026.");
    expect(page).not.toContain("Në libra");
  });

  it("says when there is no asset yet", async () => {
    month = decMonth({ assets: [], total: "0.00" });
    const html = await screen();
    const page = text(html);
    expect(page).toContain("Nuk ka asnjë pajisje në dhjetor 2026.");
    expect(page).not.toContain("Në libra");
    expect(page).not.toContain("nuk ka amortizim në dhjetor");
    expect(button(html, sq["assets.add"])).toBeDefined();
  });

  it("shows an error when the month can't be read", async () => {
    month = null;
    expect(await screen()).toContain('role="alert"');
  });

  it("speaks English", async () => {
    const page = text(await screen("admin", "en"));
    expect(page).toContain(en["assets.add"]);
    expect(page).toContain("Book December 2026 depreciation");
    expect(page).toContain("Depreciation, December 2026");
    expect(page).toContain("Mikser industrial from November 2026 to October 2031");
    expect(page).toContain("In the books Account Debit Credit 6300 Depreciation expense 170,00 – 6840 Other expenses 27,77 – 1290 Accumulated depreciation of equipment – 197,77");
  });
});
