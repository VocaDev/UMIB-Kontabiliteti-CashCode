import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentsStore } from "./store";

// The actions run with a fake session and a fake store: the store's own reads and writes are
// tested in supabase-store.test.ts.
const C = "11111111-1111-4111-8111-111111111111";
const DOC = "22222222-2222-4222-8222-222222222222";
const DRAFT = "33333333-3333-4333-8333-333333333333";
let signedIn: string | null = "user-1";
const store = {
  listDocuments: vi.fn(),
  listQuestions: vi.fn(),
  prepareUpload: vi.fn<DocumentsStore["prepareUpload"]>(async () => ({ id: DOC, target: { bucket: "documents" as const, path: `${C}/${DOC}` } })),
  addDocument: vi.fn<DocumentsStore["addDocument"]>(async () => ({ ok: true })),
  postDraft: vi.fn<DocumentsStore["postDraft"]>(async () => ({ ok: true, data: { entryId: "e1" } })),
  rejectDraft: vi.fn<DocumentsStore["rejectDraft"]>(async () => ({ ok: true, data: null })),
};
const rpc = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: signedIn ? { id: signedIn } : null } }) } }),
}));
vi.mock("./store", () => ({ store }));

const { approveDraft, askOwner, confirmUpload, fulfilDocumentRequest, rejectDraftReply, requestUpload } = await import("./actions");
const { revalidatePath } = await import("next/cache");
const { after } = await import("next/server");
const { wakeWorker } = await import("../ai/wake");

const file = { companyId: C, fileName: "fatura.pdf", mimeType: "application/pdf", sizeBytes: 2048 };
const added = { companyId: C, id: DOC, fileName: "fatura.pdf", fileSha256: "a".repeat(64) };

beforeEach(() => {
  signedIn = "user-1";
  vi.clearAllMocks();
});

describe("documents actions", () => {
  const request = { requestId: DRAFT, documentId: DOC };

  it("validates both request upload ids and requires a signed-in user", async () => {
    for (const input of [{ ...request, requestId: "invalid" }, { ...request, documentId: "invalid" }]) {
      expect(await fulfilDocumentRequest(input)).toEqual({ ok: false, code: "invalid" });
    }
    signedIn = null;
    expect(await fulfilDocumentRequest(request)).toEqual({ ok: false, code: "signedOut" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([["KX006", "notFound"], ["KX010", "alreadyDone"], ["other", "failed"]])(
    "maps fulfil_request error %s to %s", async (message, code) => {
      rpc.mockResolvedValueOnce({ error: { code: "P0001", message } });
      expect(await fulfilDocumentRequest(request)).toEqual({ ok: false, code });
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("attaches the uploaded document and revalidates both CEO pages", async () => {
    rpc.mockResolvedValueOnce({ error: null });
    expect(await fulfilDocumentRequest(request)).toEqual({ ok: true, data: null });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("fulfil_request", { p_request_id: DRAFT, p_document_id: DOC });
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([["/send-documents"], ["/summary"]]);
  });

  it("refuses everything when nobody is signed in", async () => {
    signedIn = null;
    expect(await requestUpload(file)).toEqual({ ok: false, code: "signedOut" });
    expect(await approveDraft({ companyId: C, id: DRAFT })).toEqual({ ok: false, code: "signedOut" });
    expect(store.prepareUpload).not.toHaveBeenCalled();
  });

  it("uploads in two steps, wakes the worker and refreshes the page", async () => {
    expect(await requestUpload(file)).toEqual({ ok: true, data: { documentId: DOC, target: { bucket: "documents", path: `${C}/${DOC}` } } });
    expect(await confirmUpload(added)).toEqual({ ok: true, data: null });
    expect(store.addDocument).toHaveBeenCalledWith(added);
    expect(after).toHaveBeenCalledWith(wakeWorker);
    expect(revalidatePath).toHaveBeenCalledWith("/business-documents");
  });

  it("passes the store's refusal on, without a wake", async () => {
    store.addDocument.mockResolvedValueOnce({ ok: false, code: "duplicate" });
    expect(await confirmUpload(added)).toEqual({ ok: false, code: "duplicate" });
    expect(after).not.toHaveBeenCalled();
  });

  it("checks the ids are UUIDs and the file's SHA-256 before the store", async () => {
    expect(await requestUpload({ ...file, companyId: "COMP_02" })).toEqual({ ok: false, code: "invalid" });
    expect(await confirmUpload({ ...added, fileSha256: "abc" })).toEqual({ ok: false, code: "invalid" });
    expect(await approveDraft({ companyId: C, id: "draft-3" })).toEqual({ ok: false, code: "invalid" });
    expect(store.prepareUpload).not.toHaveBeenCalled();
    expect(store.postDraft).not.toHaveBeenCalled();
  });

  it("checks the file on the server too", async () => {
    expect(await requestUpload({ ...file, fileName: "x.gif", mimeType: "image/gif" })).toEqual({ ok: false, code: "fileType" });
  });

  it("gives a user outside the company notFound", async () => {
    store.prepareUpload.mockResolvedValueOnce(null);
    expect(await requestUpload(file)).toEqual({ ok: false, code: "notFound" });
  });

  it("posts a draft through the store and returns the ledger's codes", async () => {
    expect(await approveDraft({ companyId: C, id: DRAFT })).toEqual({ ok: true, data: null });
    expect(store.postDraft).toHaveBeenCalledWith(DRAFT);
    store.postDraft.mockResolvedValueOnce({ ok: false, code: "KX010" });
    expect(await approveDraft({ companyId: C, id: DRAFT })).toEqual({ ok: false, code: "KX010" });
  });

  it("says \"Jo\" through the store, refreshes the page, and passes the ledger's codes on", async () => {
    expect(await rejectDraftReply({ companyId: C, id: DRAFT })).toEqual({ ok: true, data: null });
    expect(store.rejectDraft).toHaveBeenCalledWith(DRAFT);
    expect(revalidatePath).toHaveBeenCalledWith("/business-documents");
    store.rejectDraft.mockResolvedValueOnce({ ok: false, code: "KX010" });
    expect(await rejectDraftReply({ companyId: C, id: DRAFT })).toEqual({ ok: false, code: "KX010" });
    expect(await rejectDraftReply({ companyId: C, id: "draft-3" })).toEqual({ ok: false, code: "invalid" });
    signedIn = null;
    expect(await rejectDraftReply({ companyId: C, id: DRAFT })).toEqual({ ok: false, code: "signedOut" });
    expect(store.rejectDraft).toHaveBeenCalledTimes(2);
  });

  it("turns an unexpected store error into \"failed\" instead of throwing", async () => {
    store.postDraft.mockRejectedValueOnce(new Error("connection lost"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await approveDraft({ companyId: C, id: DRAFT })).toEqual({ ok: false, code: "failed" });
  });
});

describe("askOwner (Pyet pronarin, #181)", () => {
  it("sends the trimmed question as a document request of kind other", async () => {
    rpc.mockResolvedValueOnce({ error: null });
    expect(await askOwner({ companyId: C, note: "  Çka është kjo pagesë?  " })).toEqual({ ok: true, data: null });
    expect(rpc).toHaveBeenCalledWith("request_document", { p_company_id: C, p_kind: "other", p_note: "Çka është kjo pagesë?" });
    expect(revalidatePath).toHaveBeenCalledWith("/approve");
  });

  it("refuses an empty or too long question, or a bad client id, without calling the database", async () => {
    for (const input of [{ companyId: C, note: "   " }, { companyId: C, note: "x".repeat(501) }, { companyId: "x", note: "Pyetje" }]) {
      expect(await askOwner(input)).toEqual({ ok: false, code: "invalid" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("an owner or another company's user gets notAllowed (KX006), anything else failed", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "P0001", message: "KX006" } });
    expect(await askOwner({ companyId: C, note: "Pyetje" })).toEqual({ ok: false, code: "notAllowed" });
    rpc.mockResolvedValueOnce({ error: { code: "22023", message: "note too long" } });
    expect(await askOwner({ companyId: C, note: "Pyetje" })).toEqual({ ok: false, code: "failed" });
  });

  it("too many questions in an hour (KX023) is its own answer", async () => {
    rpc.mockResolvedValueOnce({ error: { code: "P0001", message: "KX023" } });
    expect(await askOwner({ companyId: C, note: "Pyetje" })).toEqual({ ok: false, code: "tooMany" });
  });
});
