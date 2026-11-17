"use server";

// The documents actions (notes/architecture.md, section 5): get the user, check the input,
// do the work through the store as that user, return { ok } or { ok: false, code }, refresh
// the page. An unexpected error becomes "failed" here, so the screen shows a message next
// to the button instead of the error page.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { parseDraftChange, parseNewDocument, parseTarget, parseUploadRequest } from "./schema";
import { store, type UploadTarget } from "./store";
import type { ActionResult } from "./types";

const PAGE = "/business-documents";

async function asUser<T>(work: (userId: string) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(data.user.id);
  } catch (error) {
    // Only the error goes to the server log, never the document's data.
    console.error("documents action failed", error);
    return { ok: false, code: "failed" };
  }
}

/** Upload step 1: checks the file details and the company, and returns where to upload. */
export async function requestUpload(input: unknown): Promise<ActionResult<{ documentId: string; target: UploadTarget }>> {
  return asUser(async (userId) => {
    const parsed = parseUploadRequest(input);
    if (!parsed.ok) return parsed;
    const prepared = await store.prepareUpload(userId, parsed.data.companyId);
    if (!prepared) return { ok: false, code: "notFound" };
    return { ok: true, data: { documentId: prepared.id, target: prepared.target } };
  });
}

/** Upload step 2: the file is in Storage. Writes the document and starts the AI. */
export async function confirmUpload(input: unknown): Promise<ActionResult> {
  return asUser(async (userId) => {
    const parsed = parseNewDocument(input);
    if (!parsed.ok) return parsed;
    const added = await store.addDocument(userId, parsed.data);
    if (!added.ok) return added;
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

/** "Ndrysho": the owner corrects the amount or the date of a draft. */
export async function changeDraft(input: unknown): Promise<ActionResult> {
  return asUser(async (userId) => {
    const parsed = parseDraftChange(input);
    if (!parsed.ok) return parsed;
    const { companyId, id, amount, entryDate } = parsed.data;
    if (!(await store.changeDraft(userId, companyId, id, { amount, entryDate }))) return { ok: false, code: "notFound" };
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}

/** "Po": posts the draft through post_draft. */
export async function approveDraft(input: unknown): Promise<ActionResult> {
  return asUser(async (userId) => {
    const parsed = parseTarget(input);
    if (!parsed.ok) return parsed;
    const result = await store.postDraft(userId, parsed.data.companyId, parsed.data.id);
    if (!result.ok) return result;
    revalidatePath(PAGE);
    return { ok: true, data: null };
  });
}
