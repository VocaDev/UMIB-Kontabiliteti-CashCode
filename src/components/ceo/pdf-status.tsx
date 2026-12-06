import { getPdfJob } from "../../modules/exports/pdf";
import type { CompanyContext } from "../../modules/tenancy/queries";
import type { T } from "../business/i18n";
import { PdfPollingStatus } from "./pdf-polling-status";

export async function OwnerPdfStatus({ context, jobId, t }: {
  context: Pick<CompanyContext, "db" | "company">; jobId?: string; t: T;
}) {
  if (!jobId) return null;
  const job = jobId === "failed" ? null : await getPdfJob(context, jobId);
  if (jobId === "failed" || job?.status === "failed") {
    return <p role="status" className="mb-4 text-sm text-bad">{t("ceo.pdf.failed")}</p>;
  }
  if (!job) return null;
  if (job.status === "done") {
    return <p role="status" className="mb-4 text-sm text-ink-2">
      {t("ceo.pdf.ready")}{" "}
      <a href={`/api/export/pdf/${job.id}`} className="font-medium text-link underline">{t("ceo.pdf.download")}</a>
    </p>;
  }
  return <PdfPollingStatus key={job.id} preparing={t("ceo.pdf.preparing")} slow={t("ceo.pdf.slow")} />;
}
