import { describe, expect, it, vi } from "vitest";
import { DB_ERRORS, errorCodeOf } from "./errors";
import { verifyBooks, type Rpc } from "./post";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";

const COMPANY = "11111111-1111-4111-8111-111111111111";

const fake = (result: { data?: unknown; error?: { message?: string } | null }) => {
  const rpc = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  return { rpc, client: { rpc } satisfies Rpc };
};

describe("errorCodeOf", () => {
  it.each(DB_ERRORS)("finds %s in the database's message", (code) => {
    expect(errorCodeOf({ message: code })).toBe(code);
  });

  it("finds the code inside a longer message and ignores codes that don't exist", () => {
    expect(errorCodeOf({ message: "error: KX004 (period)" })).toBe("KX004");
    expect(errorCodeOf({ message: "KX014" })).toBe("unknown");
    expect(errorCodeOf({ message: "connection reset" })).toBe("unknown");
    expect(errorCodeOf(null)).toBe("unknown");
  });

  it("has a message in Albanian and English for every code the screens can show", () => {
    for (const messages of [sq, en] as Record<string, string>[]) {
      for (const code of [...DB_ERRORS, "auth", "unknown"]) {
        expect(messages[`errors.${code}`], `errors.${code}`).toBeTruthy();
      }
    }
  });
});

describe("verifyBooks", () => {
  it("returns null for an intact chain and the first broken seq otherwise", async () => {
    const intact = fake({ data: null });
    expect(await verifyBooks(intact.client, COMPANY)).toEqual({ ok: true, brokenAt: null });
    expect(intact.rpc).toHaveBeenCalledWith("verify_chain", { p_company_id: COMPANY });
    expect(await verifyBooks(fake({ data: 7 }).client, COMPANY)).toEqual({ ok: true, brokenAt: 7 });
  });

  it("maps a database error to its code", async () => {
    expect(await verifyBooks(fake({ error: { message: "KX006" } }).client, COMPANY)).toEqual({ ok: false, code: "KX006" });
  });
});
