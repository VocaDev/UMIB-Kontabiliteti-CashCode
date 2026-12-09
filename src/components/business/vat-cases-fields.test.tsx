// "TVSH: raste të veçanta" (#217): the fields of the three cases.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CaseAccount } from "../../modules/vat-cases/queries";
import { I18nProvider } from "../shell/i18n";
import type { Lang } from "../shell/messages";
import { CaseFields, caseValues, formCode, type CaseForm, type CaseValues } from "./vat-cases-fields";

// I18nProvider refreshes the page when the language changes.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const ACCOUNTS: CaseAccount[] = [
  { id: "x2100", code: "2100", nameSq: "Mallra për rishitje (stok)", nameEn: "Goods for resale (inventory)", type: "asset" },
  { id: "x2410", code: "2410", nameSq: "Klientët vendorë", nameEn: "Domestic customers", type: "asset" },
  { id: "x2420", code: "2420", nameSq: "Klientët e huaj", nameEn: "Foreign customers", type: "asset" },
  { id: "x2610", code: "2610", nameSq: "Banka, ProCredit", nameEn: "Bank - ProCredit", type: "asset" },
  { id: "x4020", code: "4020", nameSq: "Furnitorët e huaj", nameEn: "Foreign suppliers", type: "liability" },
  { id: "x6830", code: "6830", nameSq: "Reklamimi", nameEn: "Advertising expense", type: "expense" },
  { id: "x7010", code: "7010", nameSq: "Shitja e produkteve", nameEn: "Product sales", type: "revenue" },
  { id: "x7020", code: "7020", nameSq: "Të ardhura nga shërbimet", nameEn: "Service revenue", type: "revenue" },
];

function fields(form: CaseForm, { values = {} as CaseValues, lang = "sq" as Lang } = {}) {
  return renderToStaticMarkup(<I18nProvider initialLang={lang}>
    <CaseFields form={form} accounts={ACCOUNTS} companyId="company-a" firstDay="2026-10-01" values={values} />
  </I18nProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
/** The options of a select, by its name; the selected one marked with *. */
function select(html: string, name: string) {
  const body = new RegExp(`<select[^>]*name="${name}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1] ?? "";
  return [...body.matchAll(/<option value="([^"]*)"( selected="")?/g)].map((m) => m[1] + (m[2] ? "*" : ""));
}
const input = (html: string, name: string) => new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? "";

describe("a service bought abroad", () => {
  it("asks the supplier, the invoice, the amount without VAT, what was bought and who is owed", () => {
    const html = fields({ kind: "service" });
    const page = text(html);
    for (const label of ["Furnitori jashtë Kosovës", "Nr. i faturës", "Data e faturës", "Shuma pa TVSH", "Çka bletë", "Kujt i detyroheni, ose nga paguat"]) {
      expect(page).toContain(label);
    }
    expect(input(html, "vatCode")).toContain('value="rc_services_abroad"');
    expect(input(html, "companyId")).toContain('value="company-a"');
    expect(input(html, "entryDate")).toContain('value="2026-10-01"');
    expect(select(html, "accountId")).toEqual(["x2100", "x2410", "x2420", "x2610", "x6830*"]);
    expect(select(html, "counterAccountId")).toEqual(["x2100", "x2410", "x2420", "x2610", "x4020*"]);
    expect(html).not.toContain('name="vatPaidFromId"');
    expect(html).not.toContain('name="partnerNui"');
    expect(html).not.toContain('name="reason"');
  });
});

describe("goods imported", () => {
  it("asks the DUD, its value for VAT and rate, and what the customs VAT was paid from", () => {
    const html = fields({ kind: "goods" });
    const page = text(html);
    for (const label of ["Shitësi jashtë Kosovës", "Nr. i DUD-it", "Data e DUD-it", "Vlera për TVSH në DUD", "Norma e TVSH-së në DUD", "Çka erdhi", "Nga e paguat TVSH-në në doganë"]) {
      expect(page).toContain(label);
    }
    expect(select(html, "vatCode")).toEqual(["in_import_18*", "in_import_8"]);
    expect(page).toContain("Norma e plotë");
    expect(page).toContain("Norma e ulët");
    expect(select(html, "accountId")).toEqual(["x2100*", "x2410", "x2420", "x2610", "x6830"]);
    expect(select(html, "vatPaidFromId")).toEqual(["x2100", "x2410", "x2420", "x2610*", "x4020"]);
    expect(html).not.toContain('<input type="hidden" name="vatCode"');
  });
});

describe("a sale without VAT", () => {
  it("for an export: a revenue account, a foreign customer and the reason written for you", () => {
    const html = fields({ kind: "sale", reason: "export" });
    expect(input(html, "vatCode")).toContain('value="out_export"');
    expect(input(html, "reason")).toContain('value="Eksport mallrash jashtë Kosovës"');
    expect(select(html, "accountId")).toEqual(["x7010*", "x7020"]);
    expect(select(html, "counterAccountId")).toEqual(["x2100", "x2410", "x2420*", "x2610"]);
    expect(html).not.toContain('name="partnerNui"');
  });

  it("for an exempt sale: the buyer's NUI, a domestic customer, service revenue, and the reason left to you", () => {
    const html = fields({ kind: "sale", reason: "exemptNoCredit" });
    expect(input(html, "vatCode")).toContain('value="out_exempt"');
    expect(text(html)).toContain("NUI e blerësit");
    expect(text(html)).toContain("9 shifra, nëse blerësi e ka.");
    expect(input(html, "reason")).toContain('value=""');
    expect(select(html, "accountId")).toEqual(["x7010", "x7020*"]);
    expect(select(html, "counterAccountId")).toEqual(["x2100", "x2410*", "x2420", "x2610"]);
  });

  it("gives each reason its VAT code", () => {
    expect(formCode({ kind: "sale", reason: "servicesAbroad" })).toBe("out_services_abroad");
    expect(formCode({ kind: "sale", reason: "exemptCredit" })).toBe("out_exempt_credit");
    expect(formCode({ kind: "service" })).toBe("rc_services_abroad");
    expect(formCode({ kind: "goods" })).toBeNull();
  });
});

describe("going back to change a case", () => {
  it("keeps what was typed", () => {
    const html = fields({ kind: "goods" }, { values: {
      partnerName: "Hefe GmbH", documentNo: "2026/MIT/04417", entryDate: "2026-10-20", amount: "1850.00",
      vatCode: "in_import_8", accountId: "x6830", counterAccountId: "x2610", vatPaidFromId: "x4020",
    } });
    expect(input(html, "partnerName")).toContain('value="Hefe GmbH"');
    expect(input(html, "documentNo")).toContain('value="2026/MIT/04417"');
    expect(input(html, "entryDate")).toContain('value="2026-10-20"');
    expect(input(html, "amount")).toContain('value="1850.00"');
    expect(select(html, "vatCode")).toEqual(["in_import_18", "in_import_8*"]);
    expect(select(html, "accountId")).toContain("x6830*");
    expect(select(html, "vatPaidFromId")).toContain("x4020*");
  });

  it("reads every field of the form, empty when missing", () => {
    const data = new FormData();
    data.set("companyId", "company-a");
    data.set("vatCode", "out_export");
    data.set("amount", "500.00");
    expect(caseValues(data)).toEqual({
      companyId: "company-a", vatCode: "out_export", entryDate: "", documentNo: "", partnerName: "", partnerNui: "",
      reason: "", amount: "500.00", accountId: "", counterAccountId: "", vatPaidFromId: "",
    });
  });
});

describe("in English", () => {
  it("names the fields and the accounts in English", () => {
    const html = fields({ kind: "sale", reason: "servicesAbroad" }, { lang: "en" });
    expect(text(html)).toContain("Why there is no VAT");
    expect(input(html, "reason")).toContain('value="Service to a client outside Kosovo"');
    expect(text(html)).toContain("7020 Service revenue");
  });
});
