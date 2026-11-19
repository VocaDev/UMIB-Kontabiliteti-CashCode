import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlainDraftInput } from "./plain-draft";

let signedIn = true;
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: "u1" } : null } }) } }),
}));

const { postDraftMock, savePlainDraftMock } = await import("./mock-actions");
const { kosovoToday, mockDrafts, mockPosting } = await import("./mock-data");

const today = kosovoToday();
const rent: PlainDraftInput = {
  id: null,
  companyId: "COMP_02",
  entryDate: today,
  description: "Qiraja · Pronat Gashi SH.P.K.",
  categoryId: "cat-rent",
  amount: "120.00",
  vatCodeId: "vat-in_18",
  paidBy: "bank",
  partnerId: "part-1",
  documentId: null,
};

beforeEach(() => {
  signedIn = true;
  vi.restoreAllMocks();
});

describe("savePlainDraftMock and postDraftMock (the shapes of #142)", () => {
  it("saves a draft, posts it once (KX010 the second time), and keeps it", async () => {
    const saved = await savePlainDraftMock(rent);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(mockDrafts.get(saved.data.draftId)).toMatchObject({ status: "draft", amount: "120.00", entryDate: today });
    const posted = await postDraftMock({ draftId: saved.data.draftId });
    expect(posted.ok).toBe(true);
    expect(await postDraftMock({ draftId: saved.data.draftId })).toEqual({ ok: false, code: "KX010" });
    expect(mockDrafts.get(saved.data.draftId)?.status).toBe("posted");
    expect(await savePlainDraftMock({ ...rent, id: saved.data.draftId })).toEqual({ ok: false, code: "KX010" });
  });

  it("posts nothing into a sealed month (KX004)", async () => {
    const sealed = mockPosting(today).sealedMonths[0].month;
    const before = mockDrafts.size;
    expect(await savePlainDraftMock({ ...rent, entryDate: `${sealed}-15` })).toEqual({ ok: false, code: "KX004" });
    expect(mockDrafts.size).toBe(before);
  });

  it("checks the input again, with #141's codes", async () => {
    expect(await savePlainDraftMock({ ...rent, amount: "0.00" })).toEqual({ ok: false, code: "KX007" });
    expect(await savePlainDraftMock({ ...rent, vatCodeId: "vat-out_18" })).toEqual({ ok: false, code: "vat" });
    expect(await savePlainDraftMock({ ...rent, categoryId: "nope" })).toEqual({ ok: false, code: "invalid" });
    expect(await savePlainDraftMock({ ...rent, description: " " })).toEqual({ ok: false, code: "invalid" });
  });

  it("refuses when nobody is signed in", async () => {
    signedIn = false;
    expect(await savePlainDraftMock(rent)).toEqual({ ok: false, code: "signedOut" });
    expect(await postDraftMock({ draftId: "x" })).toEqual({ ok: false, code: "signedOut" });
  });

  it("turns a broken Supabase setup into \"failed\" instead of throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = await import("../../lib/supabase/server");
    vi.spyOn(supabase, "createClient").mockRejectedValueOnce(new Error("URL and Key are required"));
    expect(await savePlainDraftMock(rent)).toEqual({ ok: false, code: "failed" });
  });
});
