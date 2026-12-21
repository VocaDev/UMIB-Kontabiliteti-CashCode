import { expect, it } from "vitest";
import { LANGS, translate } from "./messages";

it("localizes access, loading, and verification states in both supported languages", () => {
  for (const key of ["data.signedOut", "data.noCompany", "data.loading", "data.error", "data.verifyBroken"] as const) {
    const translations = LANGS.map((lang) => translate(lang, key, { seq: 2 }));
    expect(new Set(translations).size).toBe(LANGS.length);
    expect(translations.every((message) => message.length > 0 && !message.includes("{seq}"))).toBe(true);
  }
});

it("localizes the empty client setup title in both languages", () => {
  expect(translate("sq", "clientSetup.emptyTitle")).toBe("Hapat për klientin");
  expect(translate("en", "clientSetup.emptyTitle")).toBe("Client setup");

});