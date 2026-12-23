// The Pajisjet reads (#216). Every read runs as the signed-in user: RLS returns only the user's companies, and
// depreciation_preview refuses a period of another company.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { fromCents, sumCents, toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { createClient } from "../../lib/supabase/server";
import { periodEnd, type Period } from "../periods/calendar";

type Db = Awaited<ReturnType<typeof createClient>>;

export type AssetMonth = {
  assetId: string; name: string; purchaseDate: string; cost: string; years: number; monthly: string;
  firstMonth: string; lastMonth: string; thisMonth: string; accumulated: string; left: string;
  assetAccountId: string; accumulatedAccountId: string; expenseAccountId: string;
  /** What the books hold for it now, and a sale takes off them. left is the plan: it can differ when a month went without the asset. */
  bookValue: string;
  /** Sold or scrapped in this month (#233): the price without VAT (0.00 is scrapped) and the gain, or a negative loss. */
  disposal: { date: string; proceeds: string; result: string } | null;
  /** The day it was sold or scrapped, in this month or a later one: it can't be changed or sold again. */
  disposedOn: string | null;
};
/** The month's depreciation. A month whose entry was reversed counts as not posted: runId and entryId are null again. */
export type DepreciationMonth = {
  periodId: string; year: number; month: number; status: "open" | "sealed";
  runId: string | null; entryId: string | null; assets: AssetMonth[]; total: string;
};
/**
 * An account an asset may use: fixed-asset accounts (class 1) for the asset and its accumulated depreciation,
 * expense accounts for the cost, and "money" for what a buyer pays: 2430, the banks and the cash.
 */
export type AssetAccount = { id: string; code: string; nameSq: string; nameEn: string; type: "asset" | "expense" | "money" };

type RawAsset = {
  asset_id: string; name: string; purchase_date: string; cost: string; years: number; monthly: string;
  first_month: string; last_month: string; this_month: string; accumulated: string; left: string;
  asset_account_id: string; accumulated_account_id: string; expense_account_id: string;
  book_value: string; disposed_on?: string | null; proceeds?: string | null; result?: string | null;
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
  // depreciation_preview gives the sale for the months before it too. On those months the asset was still held.
  const thisMonth = `${m.year}-${String(m.month).padStart(2, "0")}`;
  return {
    periodId: m.period_id, year: m.year, month: m.month, status: m.status, runId: m.run_id, entryId: m.entry_id,
    total: m.total,
    assets: m.assets.map((a) => ({
      assetId: a.asset_id, name: a.name, purchaseDate: a.purchase_date, cost: a.cost, years: a.years, monthly: a.monthly,
      firstMonth: a.first_month, lastMonth: a.last_month, thisMonth: a.this_month, accumulated: a.accumulated, left: a.left,
      assetAccountId: a.asset_account_id, accumulatedAccountId: a.accumulated_account_id, expenseAccountId: a.expense_account_id,
      bookValue: a.book_value,
      disposal: a.disposed_on?.slice(0, 7) === thisMonth
        ? { date: a.disposed_on, proceeds: a.proceeds ?? "0.00", result: a.result ?? "0.00" } : null,
      disposedOn: a.disposed_on ?? null,
    })),
  };
}

const MONEY = /^(2430$|26)/;

export async function getAssetAccounts(db: Db, companyId: string): Promise<AssetAccount[]> {
  const { data, error } = await db.from("accounts").select("id, code, name_sq, name_en, type")
    .eq("company_id", companyId).in("type", ["asset", "expense"]).eq("is_postable", true).eq("is_active", true)
    .order("code");
  if (error) throw new Error(`accounts failed (${error.code ?? "unknown"})`);
  return (data as { id: string; code: string; name_sq: string; name_en: string | null; type: "asset" | "expense" }[])
    // The same rule as fixed_assets_check: an asset is never on the bank, the cash or the receivables.
    .filter((a) => a.type === "expense" || a.code.startsWith("1") || MONEY.test(a.code))
    .map((a) => ({ id: a.id, code: a.code, nameSq: a.name_sq, nameEn: a.name_en ?? a.name_sq,
      type: a.type === "asset" && MONEY.test(a.code) ? "money" : a.type }));
}

type BoughtRow = { debit: string; credit: string };
type HeldRow = { cost: string; asset_disposals: { disposed_on: string } | { disposed_on: string }[] | null };

/**
 * Equipment that is in the books at the end of the month but not on the list, so no month gets its share of the cost:
 * the balance of the equipment and vehicle accounts (12.., without the accumulated depreciation 129.) minus the cost
 * of the assets the company still has. A bill booked under "Pajisje" does this. Null when there is nothing to add.
 */
export async function getUnlistedEquipment(db: Db, companyId: string, period: Period): Promise<string | null> {
  const end = periodEnd(period);
  const [booked, listed] = await Promise.all([
    readRows<BoughtRow>((from, to) => db.from("account_balances")
      .select("debit::text,credit::text,accounts!inner(code),periods!inner(year,month)").eq("company_id", companyId)
      .like("accounts.code", "12%").not("accounts.code", "like", "129%")
      .or(`year.lt.${period.year},and(year.eq.${period.year},month.lte.${period.month})`, { referencedTable: "periods" })
      .order("account_id").order("period_id").range(from, to) as unknown as PromiseLike<{ data: BoughtRow[] | null; error: unknown }>),
    readRows<HeldRow>((from, to) => db.from("fixed_assets").select("cost::text,asset_disposals(disposed_on)")
      .eq("company_id", companyId).lte("purchase_date", end).order("id").range(from, to) as unknown as PromiseLike<{ data: HeldRow[] | null; error: unknown }>),
  ]);
  const inBooks = sumCents(booked.map((row) => row.debit)) - sumCents(booked.map((row) => row.credit));
  const held = listed.filter((row) => ![row.asset_disposals ?? []].flat().some((sale) => sale.disposed_on <= end));
  const missing = inBooks - sumCents(held.map((row) => row.cost));
  return missing > toCents("0") ? fromCents(missing) : null;
}
