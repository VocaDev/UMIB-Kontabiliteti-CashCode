import { beforeEach, describe, expect, it, vi } from "vitest";

// The actions run with a fake session and a fresh mock store, where only user-1 is in COMP_02.
let signedIn: string | null = "user-1";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
}));
vi.mock("./store", async () => {
  const { createMockStore } = await import("./mock-store");
  return { store: createMockStore({ today: () => "2026-11-16", isMember: (u, c) => u === "user-1" && c === "COMP_02" }) };
});

const { approveDraft, confirmUpload, requestUpload } = await import("./actions");
const { store } = await import("./store");
const { revalidatePath } = await import("next/cache");
const { after } = await import("next/server");
const { wakeWorker } = await import("../ai/wake");

const C = "COMP_02";
const file = { companyId: C, fileName: "fatura.pdf", mimeType: "application/pdf", sizeBytes: 2048 };

beforeEach(() => {
  signedIn = "user-1";
  vi.restoreAllMocks();
  vi.mocked(revalidatePath).mockClear();
  vi.mocked(after).mockClear();
});

describe("documents actions", () => {
  it("refuses everything when nobody is signed in", async () => {
    signedIn = null;
    expect(await requestUpload(file)).toEqual({ ok: false, code: "signedOut" });
    expect(await approveDraft({ companyId: C, id: "draft-4" })).toEqual({ ok: false, code: "signedOut" });
  });

  it("uploads in two steps, wakes the worker and refreshes the page", async () => {
    const asked = await requestUpload(file);
    expect(asked.ok).toBe(true);
    if (!asked.ok) return;
    expect(asked.data.target).toBeNull();
    const added = { companyId: C, id: asked.data.documentId, fileName: file.fileName, fileSha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" };
    expect(await confirmUpload(added)).toEqual({ ok: true, data: null });
    expect(after).toHaveBeenCalledWith(wakeWorker);
    expect(revalidatePath).toHaveBeenCalledWith("/business-documents");
    // The same file again: refused, and no second wake.
    expect(await confirmUpload({ ...added, id: "d2" })).toEqual({ ok: false, code: "duplicate" });
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("needs the file's SHA-256 in step 2", async () => {
    expect(await confirmUpload({ companyId: C, id: "d1", fileName: "a.pdf", fileSha256: "abc" })).toEqual({ ok: false, code: "invalid" });
  });

  it("checks the file on the server too", async () => {
    expect(await requestUpload({ ...file, fileName: "x.gif", mimeType: "image/gif" })).toEqual({ ok: false, code: "fileType" });
  });

  it("gives a user outside the company notFound, and changes nothing", async () => {
    signedIn = "user-2";
    expect(await requestUpload(file)).toEqual({ ok: false, code: "notFound" });
    expect(await approveDraft({ companyId: C, id: "draft-3" })).toEqual({ ok: false, code: "KX006" });
    signedIn = "user-1";
    expect((await store.listQuestions("user-1", C)).map((d) => d.id)).toContain("draft-3");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("posts a draft once, then returns the ledger's KX010", async () => {
    expect(await approveDraft({ companyId: C, id: "draft-3" })).toEqual({ ok: true, data: null });
    expect(await approveDraft({ companyId: C, id: "draft-3" })).toEqual({ ok: false, code: "KX010" });
  });

  it("turns an unexpected store error into \"failed\" instead of throwing", async () => {
    vi.spyOn(store, "postDraft").mockRejectedValueOnce(new Error("connection lost"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await approveDraft({ companyId: C, id: "draft-4" })).toEqual({ ok: false, code: "failed" });
  });

  it("turns a broken Supabase setup into \"failed\" too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = await import("../../lib/supabase/server");
    vi.spyOn(supabase, "createClient").mockRejectedValueOnce(new Error("URL and Key are required"));
    expect(await requestUpload(file)).toEqual({ ok: false, code: "failed" });
  });
});
