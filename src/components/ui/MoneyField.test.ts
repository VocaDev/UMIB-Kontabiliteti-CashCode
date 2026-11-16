import { describe, expect, it } from "vitest";
import { textForParentValue } from "./MoneyField";

const NBSP = " ";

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
