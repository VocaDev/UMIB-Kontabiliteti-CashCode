// "PDF" on Raportet, on a posted invoice (#125) and of a VAT book on Muaji (#353): a form that queues the job, and the line that says
// how the PDF of ?pdf=<job id> is doing. No browser code: the user refreshes until it is ready.
import { buttonClass } from "@/components/ui";
import type { MessageKey } from "@/components/shell/messages";
import { getPdfJob, type PdfKind } from "@/modules/exports/pdf";
import { requestPdf } from "@/modules/exports/pdf-actions";
import type { CompanyContext } from "@/modules/tenancy/queries";
import type { T } from "./i18n";


export function PdfButton({ kind, target, back, label, ariaLabel, primary }: {
  kind: PdfKind; target: string; back: string; label: string; ariaLabel?: string; primary?: boolean;
}) {
  return (
    <form action={requestPdf}>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="back" value={back} />
      <button type="submit" className={buttonClass(primary ? "primary" : "soft")} aria-label={ariaLabel}>{label}</button>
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
