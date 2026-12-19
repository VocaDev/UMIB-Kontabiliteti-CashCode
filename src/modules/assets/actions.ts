"use server";

// The Pajisjet actions (#216): register and change an asset, and post the month's depreciation. Each gets the
// user, checks the input and writes as that user: RLS lets only the admin and the accountant write assets, and
// post_depreciation posts through ledger_post_entry. An unexpected error becomes "failed", so the screen shows
// a message.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import type { ActionResult } from "../ledger";
import { fromDisposeError, fromPostError, fromWriteError, type AssetErrorCode } from "./errors";
import { parseAssetChange, parseDisposal, parseNewAsset, parsePeriodId, type AssetInput } from "./schema";

const PAGE = "/equipment";

type Result<T> = ActionResult<T, AssetErrorCode>;
type Db = Awaited<ReturnType<typeof createClient>>;

async function asUser<T>(work: (db: Db) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const db = await createClient();
    const { data } = await db.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(db);
  } catch (error) {
    console.error("assets action failed", error);
    return { ok: false, code: "failed" };
  }
}

const columns = (a: AssetInput) => ({
  name: a.name, purchase_date: a.purchaseDate, cost: a.cost, useful_life_years: a.years,
  asset_account_id: a.assetAccountId, accumulated_account_id: a.accumulatedAccountId, expense_account_id: a.expenseAccountId,
});

export async function addAsset(input: unknown): Promise<Result<{ id: string }>> {
  return asUser(async (db) => {
    const parsed = parseNewAsset(input);
    if (!parsed.ok) return parsed;
    const { data, error } = await db.from("fixed_assets")
      .insert({ company_id: parsed.data.companyId, ...columns(parsed.data) }).select("id").single();
    if (error || !data) return { ok: false, code: fromWriteError(error) };
    revalidatePath(PAGE);
    return { ok: true, data: { id: (data as { id: string }).id } };
  });
}

/** Before its depreciation is posted an asset changes freely; after, only its name (the database says "locked"). */
export async function updateAsset(input: unknown): Promise<Result<null>> {
  return asUser(async (db) => {
    const parsed = parseAssetChange(input);
    if (!parsed.ok) return parsed;
    const { data, error } = await db.from("fixed_assets").update(columns(parsed.data)).eq("id", parsed.data.id).select("id");
    if (error) return { ok: false, code: fromWriteError(error) };
    // RLS hides a row the user may not change: nothing updated looks like nothing found.
    if (!data || data.length === 0) return { ok: false, code: "notFound" };
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

/** Sells or scraps an asset, once: one entry through the ledger (dispose_asset, #233). */
export async function disposeAsset(input: unknown): Promise<Result<{ id: string }>> {
  return asUser(async (db) => {
    const parsed = parseDisposal(input);
    if (!parsed.ok) return parsed;
    const { assetId, date, proceeds, accountId } = parsed.data;
    const { data, error } = await db.rpc("dispose_asset", {
      p_asset_id: assetId, p_date: date, p_proceeds: proceeds, p_account_id: accountId,
    });
    if (error || typeof data !== "string") return { ok: false, code: fromDisposeError(error) };
    revalidatePath(PAGE);
    return { ok: true, data: { id: data } };
  });
}

/** Posts the month's depreciation once: one entry through the ledger (post_depreciation). */
export async function postDepreciation(periodId: unknown): Promise<Result<{ runId: string }>> {
  return asUser(async (db) => {
    const id = parsePeriodId(periodId);
    if (!id) return { ok: false, code: "invalid" };
    const { data, error } = await db.rpc("post_depreciation", { p_period_id: id });
    if (error || typeof data !== "string") return { ok: false, code: fromPostError(error) };
    revalidatePath(PAGE);
    return { ok: true, data: { runId: data } };
  });
}
