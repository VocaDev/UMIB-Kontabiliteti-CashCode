// The form of "Ndrysho" (#214): it starts from what the AI read, and keeps the bill's VAT rate.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { DraftToChange } from "../../modules/documents/change";
import type { FormData } from "../ledger/plain-draft";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("../../modules/ledger", () => ({ errorMessageKey: (code: string) => `ledger.error.${code}` }));
const { DraftChangeForm, vatFor } = await import("./draft-change");

const data: FormData = {
  companyId: "c1", partners: [], vatRegistered: true,
  categories: [
    { id: "office", direction: "in", labelSq: "Materiale zyre", labelEn: "Office supplies", defaultVatCodeId: "v18" },
    { id: "power", direction: "in", labelSq: "Rryma", labelEn: "Electricity", defaultVatCodeId: "v8" },
    { id: "tools", direction: "in", labelSq: "Pajisje", labelEn: "Equipment", defaultVatCodeId: "i18" },
  ],
  vatCodes: [
    { id: "v18", code: "in_18", rate: "18" }, { id: "v8", code: "in_8", rate: "8" }, { id: "v0", code: "in_vat_free", rate: null },
    { id: "i18", code: "in_invest_18", rate: "18" }, { id: "i8", code: "in_invest_8", rate: "8" },
  ],
  posting: { today: "2026-12-15", openMonths: ["2026-12"], sealedMonths: [{ month: "2026-11", sealedBy: "" }] },
};
const draft: DraftToChange = { id: "d1", supplier: "Druri Plus", entryDate: "2026-12-03", amount: "118.00", categoryId: "office", vatCodeId: "v18", paidBy: "unpaid" };
const form = (over: Partial<DraftToChange> = {}, lang: Lang = "sq", lists: Partial<FormData> = {}) => renderToStaticMarkup(
  <I18nProvider initialLang={lang}>
    <DraftChangeForm draft={{ ...draft, ...over }} data={{ ...data, ...lists }} changeDraft={vi.fn()} backHref="/business-documents" />
  </I18nProvider>,
);

describe("DraftChangeForm", () => {
  it("is filled with the bill and ready to save", () => {
    const html = form();
    expect(html).toContain("<b class=\"text-ink\">Druri Plus</b>");
    expect(html).toContain('value="118,00"');
    expect(html).toContain('value="03.12.2026"');
    expect(html).toMatch(/<option value="office" selected="">Materiale zyre/);
    expect(html.match(/checked=""/g)).toHaveLength(2);
    expect(html).toContain("Ruaj ndryshimin");
    expect(html).not.toContain("aria-disabled=\"true\"");
  });
  it("says what is missing, in both languages", () => {
    expect(form({ amount: null })).toContain("Shkruani shumën.");
    expect(form({ paidBy: null })).toContain("Zgjidhni si u pagua.");
    expect(form({ entryDate: "2026-11-03" })).toContain("Muaji është mbyllur.");
    const en = form({ categoryId: "gone" }, "en");
    expect(en).toContain("Save the change");
    expect(en).not.toMatch(/selected="">Office/);
  });
  it("asks nothing about VAT in a company that isn't registered", () => {
    const html = form({ vatCodeId: null }, "sq", { vatRegistered: false });
    expect(html).not.toContain("A ka TVSH?");
    expect(html).toContain("Ruaj ndryshimin");
  });
});

describe("vatFor", () => {
  it("keeps the bill's rate in another category, under that category's code", () => {
    expect(vatFor("power", "v18", data)).toBe("v18");
    expect(vatFor("tools", "v18", data)).toBe("i18");
    expect(vatFor("office", "i8", data)).toBe("v8");
    expect(vatFor("tools", "v0", data)).toBe("v0");
  });
  it("takes the category's usual code when the bill has none, and none without VAT", () => {
    expect(vatFor("power", null, data)).toBe("v8");
    expect(vatFor("power", "v18", { ...data, vatRegistered: false })).toBeNull();
  });
});
