import { describe, expect, it } from "vitest";
import { SEAL_REASON_MAX, parseSeal } from "./schema";
const PERIOD = "11111111-1111-4111-8111-111111111111";

describe("parseSeal", () => {
  it("parses a valid seal with period id and reason", () => {
    const result = parseSeal({ periodId: PERIOD, reason: "Month checked" });
    expect(result).toEqual({
      ok: true,
      data: { periodId: PERIOD, reason: "Month checked" },
    });
  });

  it("trims reason and drops unknown fields", () => {
    const id = PERIOD;
    const result = parseSeal({ periodId: id, reason: "  Checked  ", extra: 1 });
    expect(result).toEqual({
      ok: true,
      data: { periodId: id, reason: "Checked" },
    });
  });

  it("accepts upper‑case UUID unchanged", () => {
    const id = "AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE";
    const result = parseSeal({ periodId: id, reason: "ok" });
    expect(result).toEqual({
      ok: true,
      data: { periodId: id, reason: "ok" },
    });
  });

  it.each([null, undefined, "text", 42, []])(
    "returns invalid for non‑object input %j",
    (input) => {
      const result = parseSeal(input as unknown);
      expect(result).toEqual({ ok: false, code: "invalid" });
    },
  );

  it.each([
    undefined,
    123,
    "",
    "not-a-uuid",
    "11111111-1111-4111-8111-11111111111",
    `${PERIOD}x`,
  ])(
    "returns invalid for bad periodId %j",
    (id) => {
      const result = parseSeal({ periodId: id as unknown as string, reason: "ok" });
      expect(result).toEqual({ ok: false, code: "invalid" });
    },
  );

  it("rejects when periodId fails before reason check", () => {
    const result = parseSeal({ periodId: "nope", reason: "" });
    expect(result).toEqual({ ok: false, code: "invalid" });
  });

  it.each([
    undefined,
    null,
    "",
    "   ",
    42,
  ])(
    "requires a non‑blank reason %j",
    (reason) => {
      const result = parseSeal({ periodId: PERIOD, reason: reason as unknown as string });
      expect(result).toEqual({ ok: false, code: "KX016" });
    },
  );

  it("has correct reason length limit", () => {
    expect(SEAL_REASON_MAX).toBe(500);
    const okResult = parseSeal({ periodId: PERIOD, reason: "a".repeat(500) });
    expect(okResult.ok).toBe(true);
    const okResultTrim = parseSeal({ periodId: PERIOD, reason: ` ${"a".repeat(500)} ` });
    expect(okResultTrim.ok).toBe(true);
    const invalidResult = parseSeal({ periodId: PERIOD, reason: "a".repeat(501) });
    expect(invalidResult).toEqual({ ok: false, code: "invalid" });
  });

  it("rejects reason containing NUL character", () => {
    const result = parseSeal({ periodId: PERIOD, reason: "bad\u0000reason" });
    expect(result).toEqual({ ok: false, code: "invalid" });
  });
});
