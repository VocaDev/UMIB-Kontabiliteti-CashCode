import { describe, expect, it } from "vitest";
import { percentOf } from "./books";

// Helper to avoid BigInt literals which are not allowed in ES2017 target
const c = (n: number) => BigInt(n);

describe("percentOf", () => {
  it("calculates plain percentages correctly", () => {
    expect(percentOf(c(10000), "18.00")).toBe(c(1800));
    expect(percentOf(c(10000), "8.00")).toBe(c(800));
    expect(percentOf(c(0), "18.00")).toBe(c(0));
    expect(percentOf(c(12345), "0.00")).toBe(c(0));
  });

  it("rounds to the nearest cent", () => {
    expect(percentOf(c(1), "18.00")).toBe(c(0));
    expect(percentOf(c(2), "18.00")).toBe(c(0));
    expect(percentOf(c(3), "18.00")).toBe(c(1));
    expect(percentOf(c(49), "1.00")).toBe(c(0));
  });

  it("rounds exact half values away from zero", () => {
    expect(percentOf(c(25), "18.00")).toBe(c(5));
    expect(percentOf(c(50), "1.00")).toBe(c(1));
    expect(percentOf(c(150), "1.00")).toBe(c(2));
    expect(percentOf(c(250), "1.00")).toBe(c(3));
  });

  it("mirrors negative amounts to the positive results", () => {
    expect(percentOf(c(-10000), "18.00")).toBe(c(-1800));
    expect(percentOf(c(-25), "18.00")).toBe(c(-5));
    expect(percentOf(c(-50), "1.00")).toBe(c(-1));
    expect(percentOf(c(-250), "1.00")).toBe(c(-3));
    expect(percentOf(c(-49), "1.00")).toBe(c(0));
  });

  it("mirrors results for a loop of amounts", () => {
    const amounts = [1, 3, 25, 333, 10001];
    for (const amt of amounts) {
      const pos = percentOf(c(amt), "18.00");
      const neg = percentOf(c(-amt), "18.00");
      expect(neg).toBe(-pos);
    }
  });

  it("handles rates with no decimals or a single decimal digit", () => {
    expect(percentOf(c(10000), "18")).toBe(c(1800));
    expect(percentOf(c(10000), "18.5")).toBe(c(1850));
    expect(percentOf(c(10000), "18.50")).toBe(c(1850));
  });

  it("computes large amounts accurately", () => {
    const large = BigInt("99999999999999");
    expect(percentOf(large, "18.00")).toBe(BigInt("18000000000000"));
  });

  it("throws RangeError for invalid rate strings", () => {
    const invalid = ["abc", "18,00", "18.001", ""]; // empty string also invalid
    for (const rate of invalid) {
      expect(() => percentOf(c(100), rate)).toThrow(RangeError);
    }
  });
});
