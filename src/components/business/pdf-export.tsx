// "PDF" on Raportet and on a posted invoice (#125): a form that queues the job, and the line that says
// how the PDF of ?pdf=<job id> is doing. No browser code: the user refreshes until it is ready.
import type { MessageKey } from "@/components/shell/messages";
import { getPdfJob } from "@/modules/exports/pdf";
import { requestPdf } from "@/modules/exports/pdf-actions";
import type { CompanyContext } from "@/modules/tenancy/queries";
import type { T } from "./i18n";

const SOFT = "inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-(--r) bg-soft px-3.5 text-sm font-medium text-ink transition-colors hover:bg-soft-2";

export function PdfButton({ kind, target, back, label, ariaLabel }: {
  kind: "reports" | "invoice"; target: string; back: string; label: string; ariaLabel?: string;
}) {
  return (
    <form action={requestPdf}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="back" value={back} />
      <button type="submit" className={SOFT} aria-label={ariaLabel}>{label}</button>
    </form>
  );
}

/** The status of the PDF the page was opened with, or nothing. */
export async function PdfStatus({ context, jobId, back, t }: {
  context: Pick<CompanyContext, "db" | "company">; jobId: string | undefined; back: string; t: T;
}) {
  if (!jobId) return null;
  const job = jobId === "failed" ? null : await getPdfJob(context, jobId);
  const status = jobId === "failed" ? "failed" : job?.status;
  if (!status) return null;
  const text: Record<string, MessageKey> = {
    queued: "export.pdf.preparing", running: "export.pdf.preparing", done: "export.pdf.ready", failed: "export.pdf.failed",
  };
  return (
    <p role="status" className={`mb-4 text-sm ${status === "failed" ? "text-bad" : "text-ink-2"}`}>
      {t(text[status])}{" "}
      {status === "done" && <a href={`/api/export/pdf/${job!.id}`} className="font-medium text-link underline">{t("export.pdf.download")}</a>}
      {(status === "queued" || status === "running") && (
        <a href={`${back}?pdf=${job!.id}`} className="font-medium text-link underline">{t("export.pdf.refresh")}</a>
      )}
    </p>
  );
}
