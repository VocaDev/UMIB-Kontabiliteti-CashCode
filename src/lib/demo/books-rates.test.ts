import { describe, expect, it } from "vitest";
import { ratesValidOn } from "./books";
import type { VatRate } from "./types";

const rate = (code: VatRate["code"], value: string, validFrom: string, validTo: string | null): VatRate =>
  ({ code, rate: value, labelSq: code, labelEn: code, validFrom, validTo });
const STANDARD = rate("standard", "18.00", "2020-01-01", null);
const REDUCED = rate("reduced", "8.00", "2020-01-01", null);
const ZERO = rate("zero", "0.00", "2020-01-01", "2024-12-31");
const OLD_STANDARD = rate("standard", "16.00", "2015-01-01", "2019-12-31");
const RATES = [STANDARD, REDUCED, ZERO, OLD_STANDARD];

describe("ratesValidOn", () => {
  it("keeps rates that are valid on a given date", () => {
    const result = ratesValidOn(RATES, "2022-06-15");
    expect(result).toEqual([STANDARD, REDUCED, ZERO]);
  });

  it("includes a rate on its valid_from date", () => {
    expect(ratesValidOn(RATES, "2020-01-01")).toEqual([STANDARD, REDUCED, ZERO]);
    expect(ratesValidOn(RATES, "2015-01-01")).toEqual([OLD_STANDARD]);
  });

  it("includes a rate on its valid_to date", () => {
    expect(ratesValidOn(RATES, "2019-12-31")).toEqual([OLD_STANDARD]);
    expect(ratesValidOn(RATES, "2024-12-31")).toEqual([STANDARD, REDUCED, ZERO]);
  });

  it("excludes a rate after its valid_to date", () => {
    expect(ratesValidOn(RATES, "2025-01-01")).toEqual([STANDARD, REDUCED]);
  });

  it("keeps a rate with null validTo", () => {
    expect(ratesValidOn(RATES, "2099-12-31")).toEqual([STANDARD, REDUCED]);
  });

  it("returns an empty array before the first rate", () => {
    expect(ratesValidOn(RATES, "2014-12-31")).toEqual([]);
  });

  it("returns an empty array for an empty input", () => {
    expect(ratesValidOn([], "2022-06-15")).toEqual([]);
  });

  it("does not mutate the input array", () => {
    const result = ratesValidOn(RATES, "2022-06-15");
    expect(result[0]).toBe(STANDARD);
    expect(RATES).toHaveLength(4);
  });
});
