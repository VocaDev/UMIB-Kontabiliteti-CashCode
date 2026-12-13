// "TVSH: raste të veçanta" (#217): the plain questions, and the entry shown before it is booked.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatMoney } from "../../lib/money";
import type { CasePreview } from "../../modules/vat-cases/actions";
import { I18nProvider } from "../shell/i18n";
import type { Lang, MessageKey } from "../shell/messages";
import { CaseEntry, QUESTIONS, VatCaseFlow, type Answer } from "./vat-cases-flow";

// I18nProvider and the flow refresh the page.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
// The actions run on the server; these tests never call them.
vi.mock("../../modules/vat-cases/actions", () => ({ previewVatCase: vi.fn(), postVatCase: vi.fn() }));

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ,(\d\d)/g, ",$1");
// The thousands space of formatMoney is a no-break space; text() makes it a plain one.
const fm = (v: string) => formatMoney(v).replace(/\s/g, " ");
const wrap = (node: React.ReactNode, lang: Lang = "sq") => renderToStaticMarkup(<I18nProvider initialLang={lang}>{node}</I18nProvider>);

/** Answers the questions from the first one, and says where the last answer leads. */
function follow(...keys: MessageKey[]): Answer["to"] {
  let at: Answer["to"] = "from";
  for (const key of keys) {
    if (typeof at !== "string") throw new Error(`a form has no answer ${key}`);
    const answer: Answer | undefined = QUESTIONS[at]?.answers.find((a) => a.key === key);
    if (!answer) throw new Error(`${at} has no answer ${key}`);
    at = answer.to;
  }
  return at;
}

describe("the questions", () => {
  it("lead a service bought abroad to the reverse charge form", () => {
    expect(follow("vatCases.yes", "vatCases.service")).toEqual({ kind: "service" });
  });

  it("lead goods with only import VAT to the DUD form, and goods with customs duty to the accountant", () => {
    expect(follow("vatCases.yes", "vatCases.goods", "vatCases.dutyNo")).toEqual({ kind: "goods" });
    expect(follow("vatCases.yes", "vatCases.goods", "vatCases.yes")).toBe("ask");
  });

  it("send a purchase from Kosovo back to the ordinary purchase invoice", () => {
    expect(follow("vatCases.no")).toBe("local");
    expect(QUESTIONS.local).toMatchObject({ answers: [], back: "from" });
  });

  it("never guess: «Nuk e di» always ends at the accountant", () => {
    expect(follow("vatCases.dontKnow")).toBe("ask");
    expect(follow("vatCases.yes", "vatCases.dontKnow")).toBe("ask");
    expect(QUESTIONS.why?.answers.find((a) => a.key === "vatCases.dontKnow")?.to).toBe("ask");
  });

  it("give each reason of a sale without VAT its own form", () => {
    expect(QUESTIONS.why?.answers.map((a) => a.to)).toEqual([
      { kind: "sale", reason: "export" }, { kind: "sale", reason: "servicesAbroad" },
      { kind: "sale", reason: "exemptCredit" }, { kind: "sale", reason: "exemptNoCredit" }, "ask",
    ]);
  });

  it("go back one question at a time", () => {
    expect(QUESTIONS.what?.back).toBe("from");
    expect(QUESTIONS.duty?.back).toBe("what");
    expect(QUESTIONS.from?.back).toBeUndefined();
  });
});

describe("the flow", () => {
  it("starts with a purchase from abroad and its first question", () => {
    const html = wrap(<VatCaseFlow companyId="company-a" accounts={[]} firstDay="2026-10-01" />);
    const page = text(html);
    expect(page).toContain("A erdhi kjo nga jashtë Kosovës?");
    expect(page).toContain("Shitësi ka adresë jashtë Kosovës dhe fatura nuk ka TVSH të Kosovës.");
    expect(page).toContain("Po Jo Nuk e di");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Blerje nga jashtë</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Shitje pa TVSH</);
  });
});

// The service bought abroad of post_vat_case.test.sql: 1 000,00 at 18%.
const SERVICE: CasePreview = {
  kind: "reverse_charge", vatCode: "rc_services_abroad", atkBox: "LSH 28, LB 65", rate: "18.00", base: "1000.00",
  vat: "180.00", entryDate: "2026-10-15", description: "Shërbim nga jashtë · Meta Platforms Ireland · FB-2026-10",
  lines: [
    { accountId: "a", code: "6830", nameSq: "Reklamimi", nameEn: "Advertising expense", debit: "1000.00", credit: "0.00", vatRole: "base" },
    { accountId: "b", code: "4020", nameSq: "Furnitorët e huaj", nameEn: "Foreign suppliers", debit: "0.00", credit: "1000.00", vatRole: null },
    { accountId: "c", code: "4710", nameSq: "TVSH e zbritshme", nameEn: "Input VAT", debit: "180.00", credit: "0.00", vatRole: "tax" },
    { accountId: "d", code: "4720", nameSq: "TVSH për pagesë", nameEn: "Output VAT", debit: "0.00", credit: "180.00", vatRole: "tax" },
  ],
};

describe("the entry before it is booked", () => {
  it("shows a service from abroad: the four lines, 180,00 VAT both ways, and both books", () => {
    const page = text(wrap(<CaseEntry preview={SERVICE} />));
    expect(page).toContain("Shërbim nga jashtë · Meta Platforms Ireland · FB-2026-10");
    expect(page).toContain(`6830 Reklamimi ${fm("1000.00")} –`);
    expect(page).toContain(`4020 Furnitorët e huaj – ${fm("1000.00")}`);
    expect(page).toContain("4710 TVSH e zbritshme 180,00 –");
    expect(page).toContain("4720 TVSH për pagesë – 180,00");
    expect(page).toContain("TVSH 18%: 180,00 €. E shënoni njëkohësisht si TVSH për pagesë dhe si TVSH të zbritshme");
    expect(page).toContain("Në libra: libri i shitjeve kolona 28 (kodi 6); libri i blerjeve kolona 65 (kodi 11).");
  });

  it("shows an import at the reduced rate in the purchase book with code 8", () => {
    const page = text(wrap(<CaseEntry preview={{ ...SERVICE, kind: "import", vatCode: "in_import_8", atkBox: "LB 37",
      rate: "8.00", base: "1850.00", vat: "148.00" }} />));
    expect(page).toContain("TVSH 8%: 148,00 €. Është TVSH-ja që paguat në doganë");
    expect(page).toContain("Në libra: libri i blerjeve kolona 37 (kodi 8).");
    expect(page).not.toContain("libri i shitjeve");
  });

  it("writes a rate with decimals the way the app writes money", () => {
    expect(text(wrap(<CaseEntry preview={{ ...SERVICE, rate: "8.50" }} />))).toContain("TVSH 8,5%: 180,00 €.");
  });

  it("shows a sale without VAT with no VAT and its sales book column", () => {
    const page = text(wrap(<CaseEntry preview={{ ...SERVICE, kind: "exempt", vatCode: "out_exempt", atkBox: "LSH 9",
      rate: "0.00", vat: "0.00", lines: SERVICE.lines.slice(0, 2) }} />));
    expect(page).toContain("Pa TVSH.");
    expect(page).not.toContain("E shënoni");
    expect(page).not.toContain("4710");
    expect(page).toContain("Në libra: libri i shitjeve kolona 9.");
  });

  it("speaks English", () => {
    const page = text(wrap(<CaseEntry preview={SERVICE} />, "en"));
    expect(page).toContain("6830 Advertising expense");
    expect(page).toContain("VAT 18%: 180,00 €. You record it both as VAT to pay and as deductible VAT");
    expect(page).toContain("In the books: the sales book column 28 (code 6); the purchase book column 65 (code 11).");
  });
});
