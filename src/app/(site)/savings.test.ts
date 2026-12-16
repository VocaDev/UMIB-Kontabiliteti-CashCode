import { describe, expect, it } from "vitest";
import { START, formatHours, yearlySavings } from "./savings";

describe("time calculator", () => {
  it("multiplies the bills of a year by the minutes given back", () => {
    expect(yearlySavings(START)).toEqual({ minutes: 21_600, cents: BigInt(216_000) });
  });

  it("never shows a negative saving", () => {
    expect(yearlySavings({ bills: 100, handMinutes: 1, checkMinutes: 3, hourCents: 600 }))
      .toEqual({ minutes: 0, cents: BigInt(0) });
  });

  it("rounds the money to whole cents and the hours to one decimal", () => {
    expect(yearlySavings({ bills: 1, handMinutes: 1.5, checkMinutes: 1, hourCents: 700 }).cents).toBe(BigInt(70));
    expect(formatHours(1200)).toBe("20");
    expect(formatHours(195)).toBe("3,3");
    expect(formatHours(72_000)).toBe("1\u00a0200");
  });
});
