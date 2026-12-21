// "Hiqe" on a draft invoice of Muaji (#388).
import { beforeEach, expect, it, vi } from "vitest";

let user: { id: string } | null;
let answer: { data: { id: string }[] | null; error: { message: string } | null };
const filters: unknown[][] = [];
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => {
    const query: Record<string, unknown> = { then: (resolve: (v: unknown) => unknown) => resolve(answer) };
    for (const m of ["delete", "eq", "select"]) query[m] = (...args: unknown[]) => { filters.push([m, ...args]); return query; };
    return { auth: { getUser: async () => ({ data: { user } }) }, from: (table: string) => { filters.push(["from", table]); return query; } };
  },
}));
const { removeDraftInvoice } = await import("./draft-actions");
const { revalidatePath } = await import("next/cache");
const ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  user = { id: "u1" };
  answer = { data: [{ id: ID }], error: null };
  filters.length = 0;
  vi.mocked(revalidatePath).mockClear();
});

it("deletes only that invoice, only while it is a draft, and refreshes the month", async () => {
  expect(await removeDraftInvoice({ draftId: ID })).toEqual({ ok: true, data: null });
  expect(filters).toEqual([["from", "invoices"], ["delete"], ["eq", "id", ID], ["eq", "status", "draft"], ["select", "id"]]);
  expect(revalidatePath).toHaveBeenCalledWith("/month");
});

it("says so when nothing was deleted: another company's, posted, or gone", async () => {
  answer = { data: [], error: null };
  expect(await removeDraftInvoice({ draftId: ID })).toEqual({ ok: false, code: "KX006" });
  answer = { data: null, error: { message: "KX010" } };
  expect(await removeDraftInvoice({ draftId: ID })).toEqual({ ok: false, code: "KX010" });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("refuses a bad id and a signed-out user before the database", async () => {
  expect(await removeDraftInvoice({ draftId: "x" })).toEqual({ ok: false, code: "invalid" });
  user = null;
  expect(await removeDraftInvoice({ draftId: ID })).toEqual({ ok: false, code: "signedOut" });
  expect(filters).toEqual([]);
});
