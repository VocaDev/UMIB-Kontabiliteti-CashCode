import { describe, expect, it } from "vitest";
import { getAssetAccounts, getDepreciationMonth } from "./queries";

const P = "33333333-3333-4333-8333-333333333333";
const C = "11111111-1111-4111-8111-111111111111";
const db = (data: unknown, error: { code?: string; message?: string } | null = null) => {
  const calls: unknown[][] = [];
  const chain = {
    select: (...args: unknown[]) => (calls.push(["select", ...args]), chain),
    eq: (...args: unknown[]) => (calls.push(["eq", ...args]), chain),
    in: (...args: unknown[]) => (calls.push(["in", ...args]), chain),
    order: (...args: unknown[]) => (calls.push(["order", ...args]), chain),
    then: (resolve: (value: unknown) => unknown) => resolve({ data, error }),
  };
  return {
    calls,
    client: {
      rpc: async (...args: unknown[]) => (calls.push(["rpc", ...args]), { data, error }),
      from: (table: string) => (calls.push(["from", table]), chain),
    } as never,
  };
};

describe("getDepreciationMonth", () => {
  it("reads depreciation_preview into the screen's shape", async () => {
    const one = db({
      period_id: P, year: 2026, month: 12, status: "open", run_id: null, entry_id: null, total: "20.00",
      assets: [{ asset_id: "a1", name: "Mikser", purchase_date: "2026-10-19", cost: "1200.00", years: 5, monthly: "20.00",
        first_month: "2026-11", last_month: "2031-10", this_month: "20.00", accumulated: "40.00", left: "1160.00",
        asset_account_id: "x1200", accumulated_account_id: "x1290", expense_account_id: "x6300", book_value: "1180.00" }],
    });
    expect(await getDepreciationMonth(one.client, P)).toEqual({
      periodId: P, year: 2026, month: 12, status: "open", runId: null, entryId: null, total: "20.00",
      assets: [{ assetId: "a1", name: "Mikser", purchaseDate: "2026-10-19", cost: "1200.00", years: 5, monthly: "20.00",
        firstMonth: "2026-11", lastMonth: "2031-10", thisMonth: "20.00", accumulated: "40.00", left: "1160.00",
        assetAccountId: "x1200", accumulatedAccountId: "x1290", expenseAccountId: "x6300", bookValue: "1180.00", disposal: null, disposedOn: null }],
    });
    expect(one.calls).toEqual([["rpc", "depreciation_preview", { p_period_id: P }]]);
  });

  it("reads a sale with its price and its result", async () => {
    const one = db({ year: 2026, month: 12, assets: [{ asset_id: "a1", disposed_on: "2026-12-31", proceeds: "0.00", result: "-960.00" }] });
    expect((await getDepreciationMonth(one.client, P))?.assets[0]).toMatchObject({
      disposal: { date: "2026-12-31", proceeds: "0.00", result: "-960.00" }, disposedOn: "2026-12-31" });
  });

  it("on a month before the sale the asset is still held, but marked as sold later", async () => {
    const one = db({ year: 2026, month: 10, assets: [{ asset_id: "a1", disposed_on: "2026-12-31", proceeds: "500.00", result: "10.00" }] });
    expect((await getDepreciationMonth(one.client, P))?.assets[0]).toMatchObject({ disposal: null, disposedOn: "2026-12-31" });
  });

  it("returns null for another company's month, and throws with the code only otherwise", async () => {
    expect(await getDepreciationMonth(db(null, { code: "P0001", message: "KX006" }).client, P)).toBeNull();
    await expect(getDepreciationMonth(db(null, { code: "08006", message: "connection reset" }).client, P))
      .rejects.toThrow("depreciation_preview failed (08006)");
  });
});

describe("getAssetAccounts", () => {
  it("reads the company's active posting accounts of class 1, the money accounts and the expense accounts, the English name falling back to Albanian", async () => {
    const one = db([
      { id: "x1200", code: "1200", name_sq: "Pajisjet", name_en: "Equipment", type: "asset" },
      { id: "x6300", code: "6300", name_sq: "Amortizimi", name_en: null, type: "expense" },
      { id: "x2650", code: "2650", name_sq: "Arka", name_en: "Cash", type: "asset" },
      { id: "x2430", code: "2430", name_sq: "Të tjera", name_en: "Other", type: "asset" },
      { id: "x2410", code: "2410", name_sq: "Klientët", name_en: "Customers", type: "asset" },
    ]);
    expect(await getAssetAccounts(one.client, C)).toEqual([
      { id: "x1200", code: "1200", nameSq: "Pajisjet", nameEn: "Equipment", type: "asset" },
      { id: "x6300", code: "6300", nameSq: "Amortizimi", nameEn: "Amortizimi", type: "expense" },
      { id: "x2650", code: "2650", nameSq: "Arka", nameEn: "Cash", type: "money" },
      { id: "x2430", code: "2430", nameSq: "Të tjera", nameEn: "Other", type: "money" },
    ]);
    expect(one.calls).toEqual([
      ["from", "accounts"], ["select", "id, code, name_sq, name_en, type"], ["eq", "company_id", C],
      ["in", "type", ["asset", "expense"]], ["eq", "is_postable", true], ["eq", "is_active", true], ["order", "code"],
    ]);
  });

  it("throws with the code only", async () => {
    await expect(getAssetAccounts(db(null, { code: "42501", message: "secret detail" }).client, C)).rejects.toThrow("accounts failed (42501)");
  });
});
