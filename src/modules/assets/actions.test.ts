import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import sq from "../../messages/sq.json";
import { ASSET_ERROR_CODES, assetErrorKey } from "./errors";
import { parseAssetChange, parseNewAsset } from "./schema";

// The actions run with a fake session and a fake database: who may do what is tested in
// supabase/tests/database/fixed_assets.test.sql.
const C = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";
const PERIOD = "33333333-3333-4333-8333-333333333333";
const A1200 = "44444444-4444-4444-8444-444444441200";
const A1290 = "44444444-4444-4444-8444-444444441290";
const A6300 = "44444444-4444-4444-8444-444444446300";
let signedIn = true;
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
let reply: Reply = { data: { id: ASSET }, error: null };
const calls: unknown[][] = [];
const chain = {
  insert: (row: unknown) => (calls.push(["insert", row]), chain),
  update: (row: unknown) => (calls.push(["update", row]), chain),
  eq: (column: string, value: unknown) => (calls.push(["eq", column, value]), chain),
  select: () => chain,
  single: async () => reply,
  then: (resolve: (value: Reply) => unknown) => resolve(reply),
};
const rpc = vi.fn<(name: string, args: unknown) => Promise<Reply>>(async () => reply);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({
    rpc, from: (table: string) => (calls.push(["from", table]), chain),
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u1" } : null } }) },
  }),
}));

const { addAsset, disposeAsset, postDepreciation, updateAsset } = await import("./actions");
const { revalidatePath } = await import("next/cache");
const mixer = {
  companyId: C, name: " Mikser ", purchaseDate: "2026-10-19", cost: "1 200,00", years: "5",
  assetAccountId: A1200, accumulatedAccountId: A1290, expenseAccountId: A6300,
};
const row = {
  name: "Mikser", purchase_date: "2026-10-19", cost: "1200.00", useful_life_years: 5,
  asset_account_id: A1200, accumulated_account_id: A1290, expense_account_id: A6300,
};

beforeEach(() => {
  signedIn = true;
  reply = { data: { id: ASSET }, error: null };
  calls.length = 0;
  vi.clearAllMocks();
});

describe("the asset input", () => {
  it("trims the name and reads the cost and the years as the person typed them", () => {
    expect(parseNewAsset(mixer)).toEqual({ ok: true, data: {
      companyId: C, name: "Mikser", purchaseDate: "2026-10-19", cost: "1200.00", years: 5,
      assetAccountId: A1200, accumulatedAccountId: A1290, expenseAccountId: A6300,
    } });
  });

  it.each([
    ["no name", { ...mixer, name: "  " }],
    ["a cost of zero", { ...mixer, cost: "0" }],
    ["an ambiguous cost", { ...mixer, cost: "1.234" }],
    ["no years", { ...mixer, years: "0" }],
    ["more than 50 years", { ...mixer, years: "51" }],
    ["years with a fraction", { ...mixer, years: "2.5" }],
    ["a date that doesn't exist", { ...mixer, purchaseDate: "2026-02-30" }],
    ["the same account for the asset and its depreciation", { ...mixer, accumulatedAccountId: A1200 }],
    ["an account id that isn't a UUID", { ...mixer, expenseAccountId: "6300" }],
    ["a company id that isn't a UUID", { ...mixer, companyId: "COMP_02" }],
  ])("refuses %s", (_name, input) => {
    expect(parseNewAsset(input)).toEqual({ ok: false, code: "invalid" });
  });

  it("needs the asset's id to change one", () => {
    expect(parseAssetChange({ ...mixer, id: ASSET })).toMatchObject({ ok: true, data: { id: ASSET, years: 5 } });
    expect(parseAssetChange(mixer)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("addAsset and updateAsset", () => {
  it("registers an asset as the user and refreshes the page", async () => {
    expect(await addAsset(mixer)).toEqual({ ok: true, data: { id: ASSET } });
    expect(calls).toContainEqual(["from", "fixed_assets"]);
    expect(calls).toContainEqual(["insert", { company_id: C, ...row }]);
    expect(revalidatePath).toHaveBeenCalledWith("/equipment");
  });

  it.each([
    [{ code: "42501" }, "notAllowed"], [{ code: "P0001", message: "KX003" }, "wrongAccount"],
    [{ code: "23514" }, "invalid"], [{ code: "08006", message: "connection reset" }, "failed"],
  ])("maps the refusal %o to %s, and checks the input first", async (error, expected) => {
    reply = { data: null, error };
    expect(await addAsset(mixer)).toEqual({ ok: false, code: expected });
    calls.length = 0;
    expect(await addAsset({ ...mixer, cost: "abc" })).toEqual({ ok: false, code: "invalid" });
    expect(calls).toEqual([]);
  });

  it("changes an asset by its id, says locked once it is depreciated, and notFound when nothing was changed", async () => {
    reply = { data: [{ id: ASSET }], error: null };
    expect(await updateAsset({ ...mixer, id: ASSET })).toEqual({ ok: true, data: null });
    expect(calls).toContainEqual(["update", row]);
    expect(calls).toContainEqual(["eq", "id", ASSET]);
    reply = { data: null, error: { code: "P0001", message: "KX010" } };
    expect(await updateAsset({ ...mixer, id: ASSET })).toEqual({ ok: false, code: "locked" });
    reply = { data: [], error: null };
    expect(await updateAsset({ ...mixer, id: ASSET })).toEqual({ ok: false, code: "notFound" });
  });

  it("refuses everything when nobody is signed in", async () => {
    signedIn = false;
    expect(await addAsset(mixer)).toEqual({ ok: false, code: "signedOut" });
    expect(await postDepreciation(PERIOD)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("postDepreciation", () => {
  it("posts the month through post_depreciation", async () => {
    reply = { data: "run-1", error: null };
    expect(await postDepreciation(PERIOD)).toEqual({ ok: true, data: { runId: "run-1" } });
    expect(rpc).toHaveBeenCalledWith("post_depreciation", { p_period_id: PERIOD });
    expect(revalidatePath).toHaveBeenCalledWith("/equipment");
  });

  it.each([
    ["KX010", "alreadyPosted"], ["KX004", "sealed"], ["KX006", "notAllowed"], ["KX007", "nothingToPost"],
    ["KX003", "wrongAccount"], ["KX001", "failed"], ["connection reset", "failed"],
  ])("maps %s to %s", async (message, expected) => {
    reply = { data: null, error: { message } };
    expect(await postDepreciation(PERIOD)).toEqual({ ok: false, code: expected });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a period id that isn't a UUID before the database", async () => {
    expect(await postDepreciation("2026-12")).toEqual({ ok: false, code: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("turns an unexpected error into failed", async () => {
    rpc.mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await postDepreciation(PERIOD)).toEqual({ ok: false, code: "failed" });
  });
});

describe("disposeAsset", () => {
  const sale = { assetId: ASSET, date: "2026-12-31", proceeds: "1 100,00", accountId: A1200 };

  it("sells through dispose_asset, the price as a decimal string", async () => {
    reply = { data: "disposal-1", error: null };
    expect(await disposeAsset(sale)).toEqual({ ok: true, data: { id: "disposal-1" } });
    expect(rpc).toHaveBeenCalledWith("dispose_asset", { p_asset_id: ASSET, p_date: "2026-12-31", p_proceeds: "1100.00", p_account_id: A1200 });
    expect(revalidatePath).toHaveBeenCalledWith("/equipment");
  });

  it("takes 0 for a scrapped asset", async () => {
    reply = { data: "disposal-1", error: null };
    await disposeAsset({ ...sale, proceeds: "0" });
    expect(rpc).toHaveBeenCalledWith("dispose_asset", expect.objectContaining({ p_proceeds: "0.00" }));
  });

  it("refuses a bad asset, date, price or account before the database", async () => {
    for (const bad of [{ assetId: "a1" }, { date: "2026-12-32" }, { date: null }, { proceeds: "-1" }, { proceeds: "" }, { proceeds: "abc" }, { accountId: "" }]) {
      expect(await disposeAsset({ ...sale, ...bad })).toEqual({ ok: false, code: "saleInvalid" });
    }
    expect(await disposeAsset(null)).toEqual({ ok: false, code: "saleInvalid" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["KX003", "saleAccount"], ["KX004", "saleSealed"], ["KX005", "saleInvalid"], ["KX006", "notAllowed"], ["KX007", "saleInvalid"],
    ["KX010", "alreadyDisposed"], ["KX027", "postEarlier"], ["KX028", "postedLater"], ["connection reset", "failed"],
  ])("maps %s to %s", async (message, expected) => {
    reply = { data: null, error: { message } };
    expect(await disposeAsset(sale)).toEqual({ ok: false, code: expected });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

it("has a message for every code, in Albanian and in English", () => {
  for (const code of ASSET_ERROR_CODES) {
    const key = assetErrorKey(code);
    expect((sq as Record<string, string>)[key], key).toBeTruthy();
    expect((en as Record<string, string>)[key], key).toBeTruthy();
  }
});
