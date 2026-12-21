"use server";

// "Kopja e plotë e kompanisë" (#128): the admin queues an export_backup job, the worker wakes, and the
// page comes back with ?backup=<job id>, where it shows how the backup is doing.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { after } from "next/server";
import { redirect } from "next/navigation";
import { wakeWorker } from "../ai/wake";
import { SIGN_IN_PATH } from "../tenancy/home";
import { resolveCompany } from "../tenancy/queries";

export async function requestBackup(form?: FormData): Promise<void> {
  const page = form?.get("back") === "/import-export" ? "/import-export" : "/accountant";
  const askedCompany = form?.get("company");
  let job: string | null = null;
  let signedOut = false;
  try {
    const context = await resolveCompany();
    signedOut = context.status === "signedOut";
    if (context.status === "ready" && context.role === "admin" && (askedCompany == null || askedCompany === context.company.id)) {
      // The database lets only the company's admin ask, and returns the same job while one waits.
      const { data, error } = await context.db.rpc("request_backup", { p_company_id: context.company.id });
      if (!error && typeof data === "string") job = data;
    }
  } catch (error) {
    // Only the error's name reaches the log.
    console.error("Backup request failed", error instanceof Error ? error.name : "unknown");
  }
  if (signedOut) redirect(SIGN_IN_PATH);
  if (!job) redirect(`${page}?backup=failed`);
  after(() => wakeWorker());
  redirect(`${page}?backup=${job}`);
}
