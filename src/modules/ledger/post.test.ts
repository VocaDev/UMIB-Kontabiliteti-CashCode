import { describe, expect, it, vi } from "vitest";
import { verifyBooks, type Rpc } from "./post";

const COMPANY = "11111111-1111-4111-8111-111111111111";

const fake = (result: { data?: unknown; error?: { message?: string } | null }) => {
  const rpc = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  return { rpc, client: { rpc } satisfies Rpc };
};

describe("verifyBooks", () => {
  it("returns null for an intact chain and the first broken seq otherwise", async () => {
    const intact = fake({ data: null });
    expect(await verifyBooks(intact.client, COMPANY)).toEqual({ ok: true, brokenAt: null });
    expect(intact.rpc).toHaveBeenCalledWith("verify_chain", { p_company_id: COMPANY });
    expect(await verifyBooks(fake({ data: 7 }).client, COMPANY)).toEqual({ ok: true, brokenAt: 7 });
  });

  it("maps a database error to its code, and anything else to failed", async () => {
    expect(await verifyBooks(fake({ error: { message: "KX006" } }).client, COMPANY)).toEqual({ ok: false, code: "KX006" });
    expect(await verifyBooks(fake({ error: { message: "connection reset" } }).client, COMPANY)).toEqual({ ok: false, code: "failed" });
  });
});
