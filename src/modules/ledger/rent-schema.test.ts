import { describe, expect, it } from "vitest";
import { parseRentAnswer, rentRateOn, rentTaxOf } from "./rent-schema";

const c = BigInt;

describe("the tax held back from rent (#392)", () => {
  it("takes the rate valid on the date, as hundredths of a percent", () => {
    const rates = [{ rate: "9.000", valid_from: "2015-09-01", valid_to: "2027-12-31" }, { rate: "10.500", valid_from: "2028-01-01", valid_to: null }];
    expect(rentRateOn(rates, "2026-12-01")).toBe(c(900));
    expect(rentRateOn(rates, "2028-02-01")).toBe(c(1050));
    expect(rentRateOn(rates, "2015-01-01")).toBeNull();
    expect(rentRateOn([{ rate: 9, valid_from: "2015-09-01", valid_to: null }], "2026-12-01")).toBe(c(900));
  });

  it("is 9% of the rent without VAT, half a cent up", () => {
    expect(rentTaxOf(c(30000), c(900))).toBe(c(2700));
    expect(rentTaxOf(c(33350), c(900))).toBe(c(3002)); // 30.015
    expect(rentTaxOf(c(33349), c(900))).toBe(c(3001)); // 30.0141
  });

  it("takes an entry and one of the two answers, and nothing else", () => {
    const entryId = "11111111-1111-4111-8111-11111111111A";
    expect(parseRentAnswer({ entryId, decision: "withheld" })).toEqual({ ok: true, data: { entryId: entryId.toLowerCase(), decision: "withheld" } });
    for (const bad of [null, {}, { entryId, decision: "open" }, { entryId: "1", decision: "exempt" }, { entryId }]) {
      expect(parseRentAnswer(bad)).toEqual({ ok: false, code: "invalid" });
    }
  });
});
