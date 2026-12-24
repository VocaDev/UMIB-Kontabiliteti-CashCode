import { describe, expect, it } from "vitest";
import { amountWhileTyping, textForParentValue } from "./MoneyField";

const NBSP = " ";

describe("amountWhileTyping", () => {
  it("gives the amount before the field is left, so nothing moves under the next click", () => {
    expect(["9", "90", "900", "900,5", "900,50"].map((text) => amountWhileTyping(text))).toEqual(["9.00", "90.00", "900.00", "900.50", "900.50"]);
  });

  it("gives none while the text can't be read, or can be read in two ways", () => {
    expect(["", "900,", "abc", "1.234", "-5"].map((text) => amountWhileTyping(text))).toEqual([null, null, null, null, null]);
    expect(amountWhileTyping("-5", true)).toBe("-5.00");
  });
});

describe("textForParentValue", () => {
  it("clears the field when the parent resets the value to null", () => {
    expect(textForParentValue(null, `1${NBSP}234,00`, false)).toBe("");
  });

  it("keeps what was typed while the field waits on the \"Keni menduar…?\" answer", () => {
    expect(textForParentValue(null, "1.234", true)).toBe("1.234");
  });

  it("shows a new amount from the parent in the money format", () => {
    expect(textForParentValue("590.5", "", false)).toBe("590,50");
    expect(textForParentValue("1234.00", "1.234", true)).toBe(`1${NBSP}234,00`);
  });
});
