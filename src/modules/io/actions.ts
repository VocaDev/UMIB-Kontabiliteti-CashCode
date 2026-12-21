"use server";

// The import actions (notes/architecture.md, section 5): the user, the input, the work through
// the store as that user, then { ok } or { ok: false, code }. An unexpected error becomes
// "failed", so the screen shows a message instead of the error page.
// The file is read by the import job, never inside a request.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "../../lib/supabase/server";
import { wakeWorker } from "../ai/wake";
import { parseBatchTarget, parseStartImport, type BatchTarget } from "./schema";
import { store } from "./store";
import type { ActionResult, BatchView } from "./types";

async function asUser<T>(work: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work();
  } catch (error) {
    // Only the error goes to the log, never the file's data.
    console.error("import action failed", error);
    return { ok: false, code: "failed" };
  }
}

/** For a step on a batch: checks the input, then that the batch is this company's. */
async function onBatch<T>(input: unknown, work: (target: BatchTarget, batch: BatchView) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  return asUser<T>(async () => {
    const parsed = parseBatchTarget(input);
    if (!parsed.ok) return parsed;
    const batch = await store.getBatch(parsed.data.companyId, parsed.data.batchId);
    return batch ? work(parsed.data, batch) : { ok: false, code: "notFound" };
  });
}

/** Step 1: checks the file details and writes the batch. Returns where the browser uploads. */
export async function startImport(input: unknown): Promise<ActionResult<{ batchId: string; path: string }>> {
  return asUser<{ batchId: string; path: string }>(async () => {
    const parsed = parseStartImport(input);
    if (!parsed.ok) return parsed;
    const prepared = await store.prepareImport(parsed.data);
    return prepared ? { ok: true, data: prepared } : { ok: false, code: "notFound" };
  });
}

/** Step 2: the file is uploaded. Queues the import job and wakes the worker. */
export async function finishUpload(input: unknown): Promise<ActionResult> {
  return onBatch<null>(input, async ({ batchId }) => {
    if (!(await store.queueImport(batchId))) return { ok: false, code: "notFound" };
    // The job is saved: wake the worker after the response, so the user doesn't wait for it.
    after(wakeWorker);
    return { ok: true, data: null };
  });
}

/** The preview: the screen asks every 2 seconds until the job is done. */
export async function readImport(input: unknown): Promise<ActionResult<BatchView>> {
  return onBatch<BatchView>(input, async (_target, batch) => ({ ok: true, data: batch }));
}

/** "Konfirmo": confirm_import. The database refuses a batch with errors, or the same file twice. */
export async function confirmImport(input: unknown): Promise<ActionResult<{ added: number }>> {
  return onBatch<{ added: number }>(input, async ({ batchId }, batch) => {
    if (batch.kind === "opening_balances" && batch.errors.length) return { ok: false, code: "notReady" };
    const result = await store.confirm(batchId);
    if (!result.ok) return result;
    revalidatePath("/business-bank");
    revalidatePath("/bank");
    revalidatePath("/reconciliation");
    revalidatePath("/chart-of-accounts");
    revalidatePath("/import-export");
    revalidatePath("/opening-balances");
    revalidatePath("/business-summary");
    return { ok: true, data: { added: result.added } };
  });
}

/** "Anulo": no row of the file is saved as a bank line or an account. */
export async function cancelImport(input: unknown): Promise<ActionResult> {
  return asUser<null>(async () => {
    const parsed = parseBatchTarget(input);
    if (!parsed.ok) return parsed;
    const cancelled = await store.cancel(parsed.data.companyId, parsed.data.batchId);
    return cancelled ? { ok: true, data: null } : { ok: false, code: "done" };
  });
}
