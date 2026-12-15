// The Pajisjet reads (#216). Every read runs as the signed-in user: RLS returns only the user's companies, and
// depreciation_preview refuses a period of another company.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import type { createClient } from "../../lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type AssetMonth = {
  assetId: string; name: string; purchaseDate: string; cost: string; years: number; monthly: string;
  firstMonth: string; lastMonth: string; thisMonth: string; accumulated: string; left: string;
  assetAccountId: string; accumulatedAccountId: string; expenseAccountId: string;
};
/** The month's depreciation. A month whose entry was reversed counts as not posted: runId and entryId are null again. */
export type DepreciationMonth = {
  periodId: string; year: number; month: number; status: "open" | "sealed";
  runId: string | null; entryId: string | null; assets: AssetMonth[]; total: string;
};
/** An account an asset may use: fixed-asset accounts (class 1) for the asset and its accumulated depreciation, expense accounts for the cost. */
export type AssetAccount = { id: string; code: string; nameSq: string; nameEn: string; type: "asset" | "expense" };

type RawAsset = {
  asset_id: string; name: string; purchase_date: string; cost: string; years: number; monthly: string;
  first_month: string; last_month: string; this_month: string; accumulated: string; left: string;
  asset_account_id: string; accumulated_account_id: string; expense_account_id: string;
};
type RawMonth = {
  period_id: string; year: number; month: number; status: "open" | "sealed"; run_id: string | null;
  entry_id: string | null; assets: RawAsset[]; total: string;
};

/** The month's depreciation: what was posted, or what would be posted now. Null if the period isn't the user's. */
export async function getDepreciationMonth(db: Db, periodId: string): Promise<DepreciationMonth | null> {
  const { data, error } = await db.rpc("depreciation_preview", { p_period_id: periodId });
  if (error) {
    if (/\bKX006\b/.test(error.message ?? "")) return null;
    throw new Error(`depreciation_preview failed (${error.code ?? "unknown"})`);
  }
  const m = data as RawMonth;
  return {
    periodId: m.period_id, year: m.year, month: m.month, status: m.status, runId: m.run_id, entryId: m.entry_id,
    total: m.total,
    assets: m.assets.map((a) => ({
      assetId: a.asset_id, name: a.name, purchaseDate: a.purchase_date, cost: a.cost, years: a.years, monthly: a.monthly,
      firstMonth: a.first_month, lastMonth: a.last_month, thisMonth: a.this_month, accumulated: a.accumulated, left: a.left,
      assetAccountId: a.asset_account_id, accumulatedAccountId: a.accumulated_account_id, expenseAccountId: a.expense_account_id,
    })),
  };
}

export async function getAssetAccounts(db: Db, companyId: string): Promise<AssetAccount[]> {
  const { data, error } = await db.from("accounts").select("id, code, name_sq, name_en, type")
    .eq("company_id", companyId).in("type", ["asset", "expense"]).eq("is_postable", true).eq("is_active", true)
    .order("code");
  if (error) throw new Error(`accounts failed (${error.code ?? "unknown"})`);
  return (data as { id: string; code: string; name_sq: string; name_en: string | null; type: "asset" | "expense" }[])
    // The same rule as fixed_assets_check: not the bank, the cash or the receivables.
    .filter((a) => a.type === "expense" || a.code.startsWith("1"))
    .map((a) => ({ id: a.id, code: a.code, nameSq: a.name_sq, nameEn: a.name_en ?? a.name_sq, type: a.type }));
}
