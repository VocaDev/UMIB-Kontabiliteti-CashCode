import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodContext } from "../periods/queries";

const rpc = vi.fn();
let user: { id: string } | null = { id: "u" };
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) }, rpc }) }));
const { postStockCount } = await import("./stock-actions");
const { answerRentTax } = await import("./rent-actions");
const { getStockMonth } = await import("./stock-queries");
const id = "11111111-1111-4111-8111-111111111111";

beforeEach(() => { rpc.mockReset().mockResolvedValue({ data: id, error: null }); user = { id: "u" }; });

describe("postStockCount (#392)", () => {
  it("sends the amount as text, and takes zero: everything was sold", async () => {
    expect(await postStockCount({ periodId: id, counted: "400.00" })).toEqual({ ok: true, data: null });
    expect(rpc).toHaveBeenCalledWith("post_stock_count", { p_period_id: id, p_counted: "400.00" });
    expect(await postStockCount({ periodId: id, counted: "0.00" })).toEqual({ ok: true, data: null });
  });

  it("refuses a bad input without asking the database", async () => {
    for (const counted of [null, "", "-1", "1.005", 400]) expect(await postStockCount({ periodId: id, counted })).toEqual({ ok: false, code: "KX007" });
    expect(await postStockCount({ periodId: "x", counted: "1.00" })).toEqual({ ok: false, code: "invalid" });
    user = null;
    expect(await postStockCount({ periodId: id, counted: "1.00" })).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("passes on the database's code", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "KX034" } });
    expect(await postStockCount({ periodId: id, counted: "1.00" })).toEqual({ ok: false, code: "KX034" });
  });
});

describe("answerRentTax (#392)", () => {
  it("sends the answer, and passes on a refusal", async () => {
    expect(await answerRentTax({ entryId: id, decision: "withheld" })).toEqual({ ok: true, data: null });
    expect(rpc).toHaveBeenCalledWith("post_rent_tax", { p_entry_id: id, p_decision: "withheld" });
    rpc.mockResolvedValue({ data: null, error: { message: "KX004" } });
    expect(await answerRentTax({ entryId: id, decision: "exempt" })).toEqual({ ok: false, code: "KX004" });
    expect(await answerRentTax({ entryId: id, decision: "later" })).toEqual({ ok: false, code: "invalid" });
  });
});

it("reads the month's goods in cents, and null for a month that isn't the user's", async () => {
  let rows: unknown[] = [{ last_day: "2026-10-31", book: "1000.00", sales: "900.00", counted: "400.00", sold: "600.00", left_now: "400.00", later_counted: false }];
  const db = createClient("https://test.kontix.invalid", "test-key", { global: { fetch: async () => Response.json(rows) } });
  const context = { db, period: { id } } as unknown as PeriodContext;
  expect(await getStockMonth(context)).toEqual({
    lastDay: "2026-10-31", book: BigInt(100000), sales: BigInt(90000), count: { left: BigInt(40000), sold: BigInt(60000) }, leftNow: BigInt(40000), laterCounted: false,
  });
  rows = [];
  expect(await getStockMonth(context)).toBeNull();
});
