"use server";

// The import actions (notes/architecture.md, section 5): the user, the input, the work through
// the store as that user, then { ok } or { ok: false, code }. An unexpected error becomes
// "failed", so the screen shows a message instead of the error page.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "../../lib/supabase/server";
import { wakeWorker } from "../ai/wake";
import { mockImportStore } from "./mock-store";
import { IMPORT_MAX_BYTES, parseBatchTarget, parseStartImport } from "./schema";
import { store, type ImportTarget } from "./store";
import type { ActionResult, BatchView } from "./types";

async function asUser<T>(work: (userId: string) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work(data.user.id);
  } catch (error) {
    // Only the error goes to the log, never the file's data.
    console.error("import action failed", error);
    return { ok: false, code: "failed" };
  }
}

/** Step 1: checks the file details and writes the batch. Returns where to upload. */
export async function startImport(input: unknown): Promise<ActionResult<{ batchId: string; target: ImportTarget }>> {
  return asUser(async (userId) => {
    const parsed = parseStartImport(input);
    if (!parsed.ok) return parsed;
    const prepared = await store.prepareImport(userId, parsed.data);
    return prepared ? { ok: true, data: prepared } : { ok: false, code: "notFound" };
  });
}

/** MOCK ONLY: the mock's stand-in for the upload to Storage. Delete with mock-store.ts. */
export async function uploadToMockStorage(form: FormData): Promise<ActionResult> {
  return asUser(async (userId) => {
    const target = parseBatchTarget({ companyId: form.get("companyId"), batchId: form.get("batchId") });
    const file = form.get("file");
    if (!target.ok || !(file instanceof Blob)) return { ok: false, code: "invalid" };
    if (file.size > IMPORT_MAX_BYTES) return { ok: false, code: "fileSize" };
    const received = await mockImportStore.receiveFile(userId, target.data.companyId, target.data.batchId, await file.text());
    return received ? { ok: true, data: null } : { ok: false, code: "notFound" };
  });
}

/** Step 2: the file is uploaded. The import job starts reading it. */
export async function finishUpload(input: unknown): Promise<ActionResult> {
  return asUser(async (userId) => {
    const parsed = parseBatchTarget(input);
    if (!parsed.ok) return parsed;
    const queued = await store.fileUploaded(userId, parsed.data.companyId, parsed.data.batchId);
    if (!queued) return { ok: false, code: "notFound" };
    // The job is saved: wake the worker after the response, so the user doesn't wait for it.
    after(wakeWorker);
    return { ok: true, data: null };
  });
}

/** The preview: the screen asks every 2 seconds until the job is done. */
export async function readImport(input: unknown): Promise<ActionResult<BatchView>> {
  return asUser(async (userId) => {
    const parsed = parseBatchTarget(input);
    if (!parsed.ok) return parsed;
    const batch = await store.getBatch(userId, parsed.data.companyId, parsed.data.batchId);
    return batch ? { ok: true, data: batch } : { ok: false, code: "notFound" };
  });
}

/** "Konfirmo": confirm_import. Refused while the batch has errors. */
export async function confirmImport(input: unknown): Promise<ActionResult> {
  return asUser(async (userId) => {
    const parsed = parseBatchTarget(input);
    if (!parsed.ok) return parsed;
    const result = await store.confirm(userId, parsed.data.companyId, parsed.data.batchId);
    if (!result.ok) return result;
    revalidatePath("/business-bank");
    revalidatePath("/chart-of-accounts");
    return { ok: true, data: null };
  });
}

/** "Anulo": nothing from the file is kept. */
export async function cancelImport(input: unknown): Promise<ActionResult> {
  return asUser(async (userId) => {
    const parsed = parseBatchTarget(input);
    if (!parsed.ok) return parsed;
    const cancelled = await store.cancel(userId, parsed.data.companyId, parsed.data.batchId);
    return cancelled ? { ok: true, data: null } : { ok: false, code: "done" };
  });
}
