"use server";

// The documents actions (notes/architecture.md, section 5): get the user, check the input,
// do the work through the store as that user, return { ok } or { ok: false, code }, refresh
// the page. An unexpected error becomes "failed" here, so the screen shows a message next
// to the button instead of the error page.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "../../lib/supabase/server";
import { wakeWorker } from "../ai/wake";
import { fromDbError } from "../ledger/errors";
import { parseNewDocument, parseQuestion, parseRequestUpload, parseTarget, parseUploadRequest } from "./schema";
import { store, type UploadTarget } from "./store";
import type { ActionResult, ApproveErrorCode, DocumentsErrorCode } from "./types";

const PAGE = "/business-documents";

/** Adds the shared authentication and unexpected error codes to an action. */
async function asUser<T, C extends string = DocumentsErrorCode>(
  work: (supabase: Awaited<ReturnType<typeof createClient>>) => Promise<ActionResult<T, C>>,
): Promise<ActionResult<T, C | "signedOut" | "failed">> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(supabase);
  } catch (error) {
    // Only the error goes to the server log, never the document's data.
    console.error("documents action failed", error);
    return { ok: false, code: "failed" };
  }
}

/** Upload step 1: checks the file details and the company, and returns where to upload. */
export async function requestUpload(input: unknown): Promise<ActionResult<{ documentId: string; target: UploadTarget }>> {
  return asUser(async () => {
    const parsed = parseUploadRequest(input);
    if (!parsed.ok) return parsed;
    const prepared = await store.prepareUpload(parsed.data.companyId);
    if (!prepared) return { ok: false, code: "notFound" };
    return { ok: true, data: { documentId: prepared.id, target: prepared.target } };
  });
}

/** Upload step 2: the file is in Storage. add_document writes the document and its job; then the worker is woken. */
export async function confirmUpload(input: unknown): Promise<ActionResult> {
  return asUser(async () => {
    const parsed = parseNewDocument(input);
    if (!parsed.ok) return parsed;
    const added = await store.addDocument(parsed.data);
    if (!added.ok) return added;
    // After the response, so the owner doesn't wait for the worker (see src/modules/ai/wake.ts).
    after(wakeWorker);
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

export async function fulfilDocumentRequest(input: unknown): Promise<ActionResult<null, DocumentsErrorCode | "alreadyDone">> {
  return asUser(async (supabase) => {
    const parsed = parseRequestUpload(input);
    if (!parsed.ok) return parsed;
    const { requestId, documentId } = parsed.data;
    const { error } = await supabase.rpc("fulfil_request", { p_request_id: requestId, p_document_id: documentId });
    if (error) {
      const code = error.code === "KX006" || error.code === "KX010" ? error.code : fromDbError(error);
      return { ok: false, code: code === "KX006" ? "notFound" : code === "KX010" ? "alreadyDone" : "failed" };
    }
    revalidatePath("/send-documents");
    revalidatePath("/summary");
    return { ok: true, data: null };
  });
}

/** "Po": posts the draft through the ledger's postDraft, and returns the ledger's error codes. */
export async function approveDraft(input: unknown): Promise<ActionResult<null, ApproveErrorCode>> {
  return asUser<null, ApproveErrorCode>(async () => {
    const parsed = parseTarget(input);
    if (!parsed.ok) return parsed;
    const result = await store.postDraft(parsed.data.id);
    if (!result.ok) return { ok: false, code: result.code };
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

/** "Jo": rejects the draft through the ledger's rejectDraft. Nothing is posted; the owner may say it too. */
export async function rejectDraftReply(input: unknown): Promise<ActionResult<null, ApproveErrorCode>> {
  return asUser<null, ApproveErrorCode>(async () => {
    const parsed = parseTarget(input);
    if (!parsed.ok) return parsed;
    const result = await store.rejectDraft(parsed.data.id);
    if (!result.ok) return { ok: false, code: result.code };
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

/**
 * "Pyet pronarin" on Për miratim (#181): a document request (#228) with the question as its note. The
 * owner sees it on the CEO's home; the draft stays waiting. request_document allows only the admin and
 * the accountant (KX006).
 */
export async function askOwner(input: unknown): Promise<ActionResult<null, DocumentsErrorCode | "notAllowed" | "tooMany">> {
  return asUser<null, DocumentsErrorCode | "notAllowed" | "tooMany">(async (supabase) => {
    const parsed = parseQuestion(input);
    if (!parsed.ok) return parsed;
    const { companyId, note } = parsed.data;
    const { error } = await supabase.rpc("request_document", { p_company_id: companyId, p_kind: "other", p_note: note });
    if (error) {
      // KX023: the user's limit of document requests per hour (#231, #379); it isn't a ledger code.
      if (/\bKX023\b/.test(error.message ?? "")) return { ok: false, code: "tooMany" };
      return { ok: false, code: fromDbError(error) === "KX006" ? "notAllowed" : "failed" };
    }
    revalidatePath("/approve");
    revalidatePath("/summary");
    return { ok: true, data: null };
  });
}
