import { describe, expect, it } from "vitest";
import { translate } from "../shell/messages";
import { classLabelKey, groupByClass } from "./chart-classes";

describe("groupByClass", () => {
  it("groups accounts by the first digit of the code, classes and codes in order", () => {
    const groups = groupByClass([{ code: "7010" }, { code: "1290" }, { code: "2650" }, { code: "1200" }, { code: "2100" }]);
    expect(groups).toEqual([
      { accountClass: "1", accounts: [{ code: "1200" }, { code: "1290" }] },
      { accountClass: "2", accounts: [{ code: "2100" }, { code: "2650" }] },
      { accountClass: "7", accounts: [{ code: "7010" }] },
    ]);
  });

  it("returns no groups for a company without accounts", () => {
    expect(groupByClass([])).toEqual([]);
  });
});

describe("classLabelKey", () => {
  it("names the classes of the Kosovo chart in both languages", () => {
    expect(["1", "2", "3", "4", "6", "7"].map((c) => translate("sq", classLabelKey(c)!))).toEqual([
      "Mjetet afatgjata", "Mjetet qarkulluese", "Kapitali", "Detyrimet", "Shpenzimet", "Të ardhurat",
    ]);
    expect(translate("en", classLabelKey("1")!)).toBe("Non-current assets");
  });

  it("has no name for a class outside the chart, so the page says Klasa N", () => {
    expect(classLabelKey("5")).toBeNull();
    expect(translate("sq", "books.class.other", { class: "5" })).toBe("Klasa 5");
  });
});
