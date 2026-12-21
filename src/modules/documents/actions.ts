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
import { parseAnswer, parseNewDocument, parseQuestion, parseRequestUpload, parseTarget, parseUploadRequest } from "./schema";
import { store, type UploadTarget } from "./store";
import type { ActionResult, AnswerErrorCode, ApproveErrorCode, DocumentsErrorCode } from "./types";

const PAGE = "/business-documents";
// Every page that lists the documents: the own business's, the accountant's inbox and the CEO's.
const DOCUMENT_PAGES = [PAGE, "/documents", "/send-documents", "/summary"];
// Where a question to the owner and its answer show.
const QUESTION_PAGES = ["/approve", "/documents", "/send-documents", "/summary", PAGE, "/business-summary"];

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

/**
 * Upload step 2: the file is in Storage. add_document writes the document and its job; then the worker is woken.
 * The id it returns is another one when the file is a document that failed: that one is read again (#389).
 */
export async function confirmUpload(input: unknown): Promise<ActionResult<{ documentId: string }>> {
  return asUser(async () => {
    const parsed = parseNewDocument(input);
    if (!parsed.ok) return parsed;
    const added = await store.addDocument(parsed.data);
    if (!added.ok) return added;
    // After the response, so the owner doesn't wait for the worker (see src/modules/ai/wake.ts).
    after(wakeWorker);
    DOCUMENT_PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, data: { documentId: added.documentId } };
  });
}

/** "Provo përsëri" on a document the AI couldn't read (#389): it goes back in the queue, and the worker is woken. */
export async function retryDocument(input: unknown): Promise<ActionResult> {
  return asUser(async () => {
    const parsed = parseTarget(input);
    if (!parsed.ok) return parsed;
    const retried = await store.retryDocument(parsed.data.id);
    if (!retried.ok) return retried;
    after(wakeWorker);
    DOCUMENT_PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, data: null };
  });
}

/** The owner's answer in words (#389): to a request of the accountant, or to the question of a waiting draft. */
export async function answerQuestion(input: unknown): Promise<ActionResult<null, AnswerErrorCode>> {
  return asUser<null, AnswerErrorCode>(async (supabase) => {
    const parsed = parseAnswer(input);
    if (!parsed.ok) return parsed;
    const { kind, id, text } = parsed.data;
    const { error } = kind === "draft"
      ? await supabase.rpc("answer_draft", { p_draft_id: id, p_answer: text })
      : await supabase.rpc("answer_request", { p_request_id: id, p_answer: text });
    if (error) {
      const code = fromDbError(error);
      return { ok: false, code: code === "KX006" ? "notAllowed" : code === "KX010" ? "closed" : code === "KX007" ? "invalid" : "failed" };
    }
    QUESTION_PAGES.forEach((path) => revalidatePath(path));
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
 * "Pyet pronarin" on Për miratim (#181): a question about the draft (#389), kept as a document request that names
 * it. The owner sees it on the CEO's home and answers in words or with a document; the draft stays waiting.
 * ask_about_draft allows only the admin and the accountant (KX006), and one waiting question per draft (KX010).
 */
export async function askOwner(input: unknown): Promise<ActionResult<null, DocumentsErrorCode | "notAllowed" | "closed">> {
  return asUser<null, DocumentsErrorCode | "notAllowed" | "closed">(async (supabase) => {
    const parsed = parseQuestion(input);
    if (!parsed.ok) return parsed;
    const { error } = await supabase.rpc("ask_about_draft", { p_draft_id: parsed.data.draftId, p_question: parsed.data.note });
    if (error) {
      // KX023: the user's limit of document requests per hour (#231, #379); it isn't a ledger code.
      if (/\bKX023\b/.test(error.message ?? "")) return { ok: false, code: "tooMany" };
      const code = fromDbError(error);
      return { ok: false, code: code === "KX006" ? "notAllowed" : code === "KX010" ? "closed" : "failed" };
    }
    QUESTION_PAGES.forEach((path) => revalidatePath(path));
    return { ok: true, data: null };
  });
}
