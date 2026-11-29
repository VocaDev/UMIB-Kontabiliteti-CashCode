// The company backup of #128 on the app's side: how a backup job is doing, and its download.
// The worker (services/ai) writes the ZIP at backups/{company_id}/{job_id}; only admins may read it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { unstable_rethrow } from "next/navigation";
import { resolveCompany, type CompanyContext } from "../tenancy/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type BackupJob = { id: string; status: "queued" | "running" | "done" | "failed"; created_at: string };

/** A backup job of the open company, read as the user (RLS), or null for anything else. */
export async function getBackupJob({ db, company }: Pick<CompanyContext, "db" | "company">, jobId: string): Promise<BackupJob | null> {
  if (!UUID.test(jobId)) return null;
  const { data, error } = await db.from("jobs").select("id,status,created_at")
    .eq("id", jobId).eq("company_id", company.id).eq("type", "export_backup").maybeSingle();
  if (error) throw error;
  return data as BackupJob | null;
}

/**
 * GET /api/export/backup/<job id>: a done backup of the open company, for its admin only, goes to a
 * signed link that works for 60 seconds. Storage checks the admin again (the bucket's read policy).
 */
export async function downloadBackup(jobId: string): Promise<Response> {
  try {
    const context = await resolveCompany();
    if (context.status === "signedOut") return new Response(null, { status: 401 });
    if (context.status !== "ready" || context.role !== "admin") return new Response(null, { status: 404 });
    const job = await getBackupJob(context, jobId);
    if (!job || job.status !== "done") return new Response(null, { status: 404 });
    const name = `kontix-backup-${job.created_at.slice(0, 10)}.zip`;
    const { data, error } = await context.db.storage.from("backups")
      .createSignedUrl(`${context.company.id}/${job.id}`, 60, { download: name });
    if (error || !data?.signedUrl) return new Response(null, { status: 404 });
    return new Response(null, { status: 303, headers: { Location: data.signedUrl, "Cache-Control": "private, no-store" } });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Could not download the backup", typeof error === "object" && error && "code" in error ? error.code : undefined);
    return new Response(null, { status: 500 });
  }
}
