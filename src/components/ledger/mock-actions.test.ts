import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlainDraftInput } from "./plain-draft";

let signedIn = true;
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u1" } : null } }) } }),
}));

const { postDraftMock, saveDraftMock } = await import("./mock-actions");
const { kosovoToday, mockDrafts, mockPosting } = await import("./mock-data");

const today = kosovoToday();
const rent: PlainDraftInput = {
  companyId: "COMP_02",
  source: "manual",
  direction: "out",
  categoryId: "cat-rent",
  partnerId: "part-1",
  gross: "120.00",
  vatCodeId: "vat-in_18",
  entryDate: today,
  paidBy: "bank",
};

beforeEach(() => {
  signedIn = true;
  vi.restoreAllMocks();
});

describe("saveDraftMock and postDraftMock", () => {
  it("saves a draft, posts it once, and keeps it", async () => {
    const saved = await saveDraftMock(rent);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(mockDrafts.get(saved.draftId)).toMatchObject({ status: "draft", gross: "120.00", entryDate: today });
    expect(await postDraftMock(saved.draftId)).toEqual({ ok: true });
    expect(await postDraftMock(saved.draftId)).toEqual({ ok: false, code: "invalid" });
    expect(mockDrafts.get(saved.draftId)?.status).toBe("posted");
  });

  it("posts nothing into a sealed month", async () => {
    const sealed = mockPosting(today).sealedMonths[0].month;
    const before = mockDrafts.size;
    expect(await saveDraftMock({ ...rent, entryDate: `${sealed}-15` })).toEqual({ ok: false, code: "sealed" });
    expect(mockDrafts.size).toBe(before);
  });

  it("checks the input again on the server", async () => {
    expect(await saveDraftMock({ ...rent, gross: "0.00" })).toEqual({ ok: false, code: "amount" });
    expect(await saveDraftMock({ ...rent, categoryId: "cat-sales" })).toEqual({ ok: false, code: "category" });
  });

  it("refuses when nobody is signed in", async () => {
    signedIn = false;
    expect(await saveDraftMock(rent)).toEqual({ ok: false, code: "signedOut" });
    expect(await postDraftMock("x")).toEqual({ ok: false, code: "signedOut" });
  });

  it("turns a broken Supabase setup into \"failed\" instead of throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = await import("../../lib/supabase/server");
    vi.spyOn(supabase, "createClient").mockRejectedValueOnce(new Error("URL and Key are required"));
    expect(await saveDraftMock(rent)).toEqual({ ok: false, code: "failed" });
  });
});
