// "Kopja e plotë e kompanisë" (#128), on the accountant view until Cilësimet → Kompania exists. Only the
// company's admin sees the button; the database and the bucket check the admin again.
import { unstable_rethrow } from "next/navigation";
import { buttonClass } from "@/components/ui";
import type { MessageKey } from "@/components/shell/messages";
import { getBackupJob } from "@/modules/exports/backup";
import { requestBackup } from "@/modules/exports/backup-actions";
import { resolveCompany } from "@/modules/tenancy/queries";
import type { T } from "./i18n";
import { Section } from "./parts";

export async function BackupSection({ jobId, t, back = "/accountant" }: { jobId?: string; t: T; back?: "/accountant" | "/import-export" }) {
  let context: Awaited<ReturnType<typeof resolveCompany>>;
  let job: Awaited<ReturnType<typeof getBackupJob>> = null;
  try {
    context = await resolveCompany();
    if (context.status === "ready" && context.role === "admin" && jobId && jobId !== "failed") job = await getBackupJob(context, jobId);
  } catch (error) {
    // A redirect or a dynamic-render signal goes on to Next; a database error is shown, not hidden.
    unstable_rethrow(error);
    console.error("Could not load the backup section", typeof error === "object" && error && "code" in error ? error.code : undefined);
    return (
      <Section title={t("backup.title")}>
        <p role="alert" className="text-bad">{t("data.error")}</p>
      </Section>
    );
  }
  if (context.status !== "ready") return null;
  const admin = context.role === "admin";
  const status = jobId === "failed" ? "failed" : job?.status;
  const text: Record<string, MessageKey> = {
    queued: "backup.preparing", running: "backup.preparing", done: "backup.ready", failed: "backup.failed",
  };
  return (
    <Section title={t("backup.title")}>
      <p className="text-ink-2">{t("backup.help")}</p>
      {admin ? (
        <form action={requestBackup} className="mt-4">
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="company" value={context.company.id} />
          <button type="submit" className={buttonClass("soft")}>{t("backup.make")}</button>
        </form>
      ) : <p className="mt-4 text-sm text-ink-2">{t("backup.adminOnly")}</p>}
      {admin && status && (
        <p role="status" className={`mt-3 text-sm ${status === "failed" ? "text-bad" : "text-ink-2"}`}>
          {t(text[status])}{" "}
          {status === "done" && <a href={`/api/export/backup/${job!.id}`} className="font-medium text-link underline">{t("backup.download")}</a>}
          {(status === "queued" || status === "running") && (
            <a href={`${back}?backup=${job!.id}`} className="font-medium text-link underline">{t("export.pdf.refresh")}</a>
          )}
        </p>
      )}
    </Section>
  );
}
