import { describe, expect, it } from "vitest";
import { formatMoney } from "../../lib/money";
import { translate, type Lang, type MessageKey, type MessageVars } from "../shell/messages";
import { historyText, questionText, reasonText, warningText } from "./draft-text";

const t = (lang: Lang) => (key: MessageKey, vars?: MessageVars) => translate(lang, key, vars);
const sq = t("sq");
const en = t("en");

describe("the warnings before \"Po\"", () => {
  it("names the entry a duplicate repeats, with the date as people read it", () => {
    const w = { code: "duplicate", entryNo: "RK-2026-0012", entryDate: "2026-10-05" } as const;
    expect(warningText(sq, w)).toBe("Kjo faturë duket e regjistruar më 05.10.2026 (RK-2026-0012). Kontrollojeni para se të thoni «Po».");
    expect(warningText(en, w)).toBe("This bill looks already recorded on 05.10.2026 (RK-2026-0012). Check it before you say Yes.");
  });

  it("says when the same bill is still waiting in another draft", () => {
    expect(warningText(sq, { code: "duplicate", entryNo: null, entryDate: null })).toBe(
      "Një faturë tjetër me të njëjtin furnitor dhe të njëjtën shumë pret ende përgjigje.",
    );
  });

  it("names the VAT rates, never a percentage", () => {
    const w = { code: "vat_rate", category: "Rryma", expected: "reduced", found: ["standard"] } as const;
    expect(warningText(sq, w)).toBe("Kjo faturë ka TVSH me normën standarde, por «Rryma» zakonisht ka normën e reduktuar.");
    expect(warningText(en, w)).toBe("This bill has VAT at the standard rate, but “Rryma” usually has the reduced rate.");
    expect(warningText(sq, w)).not.toMatch(/%/);
  });

  it("says when the category usually has no VAT at all", () => {
    const w = { code: "vat_rate", category: "Komisione bankare", expected: null, found: ["standard", "reduced"] } as const;
    expect(warningText(sq, w)).toBe("Kjo faturë ka TVSH me normën standarde, normën e reduktuar, por «Komisione bankare» zakonisht nuk ka TVSH.");
  });

  it("names the supplier without a NUI and says where to add it", () => {
    expect(warningText(sq, { code: "no_nui", supplier: "Rryma KESCO" })).toBe("Furnitori «Rryma KESCO» nuk ka NUI. Shtojeni te Partnerët.");
    expect(warningText(en, { code: "no_nui", supplier: "Rryma KESCO" })).toBe("The supplier “Rryma KESCO” has no NUI. Add it in Partners.");
  });

  it("gives the total and the usual amount in the app's money format", () => {
    const w = { code: "unusual_amount", total: "1354.00", usual: "98.33" } as const;
    expect(warningText(sq, w)).toBe(`${formatMoney("1354.00")} € është shumë më tepër se zakonisht nga ky furnitor (rreth 98,33 €).`);
    expect(warningText(en, w)).toBe(`${formatMoney("1354.00")} € is much more than usual from this supplier (about 98,33 €).`);
  });
});

describe("\"Pse?\": the supplier's last entries", () => {
  const entries = [
    { entryNo: "RK-3", entryDate: "2026-10-08", total: "59.00", accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: "Office supplies" },
    { entryNo: "RK-2", entryDate: "2026-10-05", total: "118.00", accountCode: "6600", accountNameSq: "Materiale zyre", accountNameEn: null },
    { entryNo: "RK-1", entryDate: "2026-10-01", total: "118.00", accountCode: null, accountNameSq: null, accountNameEn: null },
  ];

  it("reads as one sentence, newest first, with the account in the user's language", () => {
    expect(historyText(sq, "sq", entries)).toBe("08.10.2026: 59,00 € (Materiale zyre); 05.10.2026: 118,00 € (Materiale zyre); 01.10.2026: 118,00 €");
    expect(historyText(en, "en", entries)).toBe("08.10.2026: 59,00 € (Office supplies); 05.10.2026: 118,00 € (Materiale zyre); 01.10.2026: 118,00 €");
  });

  it("says so when the supplier has no entries yet", () => {
    expect(historyText(sq, "sq", [])).toBe("Ky furnitor nuk ka ende regjistrime.");
    expect(historyText(en, "en", [])).toBe("This supplier has no entries yet.");
  });
});

// The sentences are written by services/ai/kontix_ai/drafting.py; these are copies of what it writes.
describe("what the AI wrote, in the reader's language (#330)", () => {
  const asked = "KESCO SH.A., 48,30 €: e regjistrojmë te \"Rryma\"?";

  it("asks the question in both languages, with the account's name in English", () => {
    expect(questionText(sq, asked, null)).toBe(asked);
    expect(questionText(en, asked, "Electricity expense")).toBe("KESCO SH.A., 48,30 €: record it under \"Electricity expense\"?");
    expect(questionText(en, "Dyqani A, B, shuma e panjohur: e regjistrojmë te \"Uji\"?", null)).toContain("Dyqani A, B, shuma e panjohur");
    expect(questionText(en, "Kjo është faturë shitjeje?", null)).toBe("Is this a sales invoice?");
  });

  it("gives the reasons one by one, without the codes of the program", () => {
    const reason = "Kërkon kontroll: furnitor i ri ose pa kategori të konfirmuar, kategoria \"Rryma\" është propozim; besueshmëri e ulët në supplier_nui, date; TVSH 8%: kodi është propozim.";
    expect(reasonText(sq, reason, null)).toEqual(["Furnitori është i ri, ndaj kategoria \"Rryma\" është vetëm propozim.",
      "AI-ja nuk është e sigurt për një fushë të rëndësishme. Krahasojeni me letrën.", "Kontrolloni TVSH-në 8%."]);
    expect(reasonText(en, reason, "Electricity expense")[0]).toBe("The supplier is new, so the category \"Electricity expense\" is only a suggestion.");
    expect(reasonText(sq, "E njëjta kategori si herën e fundit nga ky furnitor. Shuma, TVSH dhe data përputhen me dokumentin.", null))
      .toEqual(["E njëjta kategori si herën e fundit nga ky furnitor.", "Shuma, TVSH-ja dhe data përputhen me dokumentin."]);
  });

  it("shows a sentence it doesn't know as it was written", () => {
    for (const text of ["Furnitori i njohur.", "Kërkon kontroll: diçka e re."]) expect(reasonText(en, text, null)).toEqual([text]);
    expect(questionText(en, "Fatura e Librarisë, 118,00 €?", null)).toBe("Fatura e Librarisë, 118,00 €?");
  });
});
