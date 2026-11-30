import { describe, expect, it } from "vitest";
import { MONEY_FORMAT, formatMoney, fromCents, moneyParts, parseMoneyInput, sumCents, toCents } from "./money";

const NBSP = "\u00A0";
const MINUS = "\u2212";

describe("toCents", () => {
  it("parses database decimal strings", () => {
    expect(toCents("1234.56")).toBe(BigInt(123456));
    expect(toCents("0.5")).toBe(BigInt(50));
    expect(toCents("7")).toBe(BigInt(700));
    expect(toCents("-0.01")).toBe(BigInt(-1));
    expect(toCents(" 12.30 ")).toBe(BigInt(1230));
  });

  it("passes cents through unchanged", () => {
    expect(toCents(BigInt(99))).toBe(BigInt(99));
  });

  it.each(["", "abc", "1,5", "1.234", "--1", "+1", "1.", ".5", "1e3", "1 000.00"])(
    "rejects %j instead of guessing",
    (bad) => {
      expect(() => toCents(bad)).toThrow(RangeError);
    },
  );
});

describe("formatMoney", () => {
  it("uses a comma for decimals and a separator for thousands", () => {
    expect(formatMoney("1234.56")).toBe(`1${NBSP}234,56`);
    expect(formatMoney("999.99")).toBe("999,99");
    expect(formatMoney("1000000")).toBe(`1${NBSP}000${NBSP}000,00`);
  });

  it("always shows two decimals", () => {
    expect(formatMoney("0.5")).toBe("0,50");
    expect(formatMoney("0.00")).toBe("0,00");
    expect(formatMoney("12")).toBe("12,00");
  });

  it("shows negatives with a real minus sign", () => {
    expect(formatMoney("-18420.35")).toBe(`${MINUS}18${NBSP}420,35`);
    expect(formatMoney(BigInt(-5))).toBe(`${MINUS}0,05`);
  });

  it("shows a dash for a missing amount", () => {
    expect(formatMoney(null)).toBe("\u2013");
    expect(formatMoney(undefined)).toBe("\u2013");
  });

  it("accepts integer cents", () => {
    expect(formatMoney(BigInt(100000))).toBe(`1${NBSP}000,00`);
  });

  it("stays exact for very large amounts", () => {
    expect(formatMoney("9999999999999.99")).toBe(
      `9${NBSP}999${NBSP}999${NBSP}999${NBSP}999,99`,
    );
  });

  it("takes both separators from the single MONEY_FORMAT constant", () => {
    expect(formatMoney("1234.56")).toBe(
      `1${MONEY_FORMAT.thousands}234${MONEY_FORMAT.decimal}56`,
    );
  });
});

describe("moneyParts", () => {
  it("splits an amount so the cents can be drawn smaller", () => {
    expect(moneyParts("-1234.05")).toEqual({
      negative: true,
      whole: `1${NBSP}234`,
      fraction: "05",
    });
  });
});

describe("sumCents", () => {
  it("adds exactly where floats would not", () => {
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumCents(["0.10", "0.20"])).toBe(BigInt(30));
  });

  it("handles negatives and mixed input", () => {
    expect(sumCents(["18420.35", "-9692.65", BigInt(5)])).toBe(BigInt(872775));
  });

  it("returns zero for an empty list", () => {
    expect(sumCents([])).toBe(BigInt(0));
  });
});

describe("fromCents", () => {
  it("writes the database text form with two decimals", () => {
    expect(fromCents(BigInt(123456))).toBe("1234.56");
    expect(fromCents(BigInt(5))).toBe("0.05");
    expect(fromCents(BigInt(0))).toBe("0.00");
    expect(fromCents(BigInt(-5))).toBe("-0.05");
  });

  it("round-trips with toCents, including the text PostgreSQL sends (numeric::text)", () => {
    for (const text of ["0.00", "1234.50", "-18420.35", "9999999999999.99"]) {
      expect(fromCents(toCents(text))).toBe(text);
    }
  });
});

describe("parseMoneyInput", () => {
  const c = (n: number) => BigInt(n);

  it("asks about \"1.234\" instead of booking 1,23 €", () => {
    expect(parseMoneyInput("1.234")).toEqual({ kind: "ambiguous", cents: c(123400) });
    expect(parseMoneyInput("12.500")).toEqual({ kind: "ambiguous", cents: c(1250000) });
  });

  it.each([
    ["1234", 123400],
    ["1 234,56", 123456],
    [`1${NBSP}234,56`, 123456],
    ["1.234,56", 123456],
    ["1234,5", 123450],
    ["0,99", 99],
    ["1.234.567", 123456700],
    ["12.5", 1250],
    ["12.50", 1250],
    ["590 €", 59000],
  ])("reads %j", (text, cents) => {
    expect(parseMoneyInput(text)).toEqual({ kind: "ok", cents: c(cents) });
  });

  it.each(["", "abc", "1,234", "1,2,3", "1.23.4", "0.234", "12.3456", "1e3", ".5", "1,"])(
    "rejects %j",
    (bad) => {
      expect(parseMoneyInput(bad)).toEqual({ kind: "invalid" });
    },
  );

  it("rejects a minus unless the field allows it", () => {
    expect(parseMoneyInput("-5")).toEqual({ kind: "invalid" });
    expect(parseMoneyInput(`${MINUS}5,10`, { allowNegative: true })).toEqual({ kind: "ok", cents: c(-510) });
  });
});
