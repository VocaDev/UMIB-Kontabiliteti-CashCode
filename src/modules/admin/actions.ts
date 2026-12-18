"use server";

// "Provo përsëri" on a failed job (#243). It checks the user and the id again, then the database function
// decides: only the platform admin, only a failed job, and it writes the audit row.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createClient } from "../../lib/supabase/server";
import { wakeWorker } from "../ai/wake";
import type { ActionResult } from "../ledger/errors";
import { fromRetryError, parseJobId, type RetryErrorCode } from "./schema";

export async function retryJob(jobId: unknown): Promise<ActionResult<null, RetryErrorCode>> {
  const id = parseJobId(jobId);
  if (!id) return { ok: false, code: "invalid" };
  try {
    const db = await createClient();
    const { data } = await db.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    const { error } = await db.rpc("admin_retry_job", { p_job_id: id });
    if (error) return { ok: false, code: fromRetryError(error) };
  } catch (error) {
    // Only the error's name reaches the log.
    console.error("job retry failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
  // The worker may be asleep: the job waits in the queue until it wakes.
  after(() => wakeWorker());
  revalidatePath("/background-jobs");
  return { ok: true, data: null };
}
