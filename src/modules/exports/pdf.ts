// The PDF exports of #125 on the app's side: how a job is doing, and its download.
// The worker (services/ai) makes the file and saves it at exports/{company_id}/{job_id}.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { unstable_rethrow } from "next/navigation";
import { periodKey } from "../periods/calendar";
import { resolveCompany, type CompanyContext } from "../tenancy/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** What a PDF can be of. The target is a posted invoice for "invoice", the year's December for "annual_pack" (#238), and the month for the others (#353 added the VAT books). */
export const PDF_KINDS = ["reports", "invoice", "vat_sales", "vat_purchases", "annual_pack"] as const;
export type PdfKind = (typeof PDF_KINDS)[number];
export type PdfJob = { id: string; status: "queued" | "running" | "done" | "failed"; export_kind: PdfKind; target_id: string };

/** The export job of the open company, read as the user (RLS), or null for anything else. */
export async function getPdfJob({ db, company }: Pick<CompanyContext, "db" | "company">, jobId: string): Promise<PdfJob | null> {
  if (!UUID.test(jobId)) return null;
  const { data, error } = await db.from("jobs").select("id,status,export_kind,target_id")
    .eq("id", jobId).eq("company_id", company.id).eq("type", "export_pdf").maybeSingle();
  if (error) throw error;
  return data as PdfJob | null;
}

const MONTH_FILES = { reports: "raportet", vat_sales: "libri-i-shitjeve", vat_purchases: "libri-i-blerjeve", annual_pack: "pasqyrat-vjetore" } as const;

/** "raportet-2026-10.pdf", "libri-i-shitjeve-2026-10.pdf", "pasqyrat-vjetore-2026.pdf" or "fatura-SH-2026-0001.pdf". */
async function fileName({ db, company }: Pick<CompanyContext, "db" | "company">, job: PdfJob): Promise<string> {
  if (job.export_kind !== "invoice") {
    const { data } = await db.from("periods").select("year,month").eq("id", job.target_id).eq("company_id", company.id).maybeSingle();
    return `${MONTH_FILES[job.export_kind]}${data ? `-${job.export_kind === "annual_pack" ? data.year : periodKey(data)}` : ""}.pdf`;
  }
  const { data } = await db.from("invoices").select("number").eq("id", job.target_id).eq("company_id", company.id).maybeSingle();
  return `fatura${data ? `-${data.number}` : ""}.pdf`.replace(/[^A-Za-z0-9._-]/g, "-");
}

/**
 * GET /api/export/pdf/<job id>: a done PDF of the user's open company goes to a signed link that
 * works for 60 seconds. Anything else (signed out, another company, not done yet) gets no link.
 */
export async function downloadPdf(jobId: string): Promise<Response> {
  try {
    const context = await resolveCompany();
    if (context.status === "signedOut") return new Response(null, { status: 401 });
    if (context.status !== "ready") return new Response(null, { status: 404 });
    const job = await getPdfJob(context, jobId);
    if (!job || job.status !== "done") return new Response(null, { status: 404 });
    const { data, error } = await context.db.storage.from("exports")
      .createSignedUrl(`${context.company.id}/${job.id}`, 60, { download: await fileName(context, job) });
    if (error || !data?.signedUrl) return new Response(null, { status: 404 });
    return new Response(null, { status: 303, headers: { Location: data.signedUrl, "Cache-Control": "private, no-store" } });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Could not download the PDF", typeof error === "object" && error && "code" in error ? error.code : undefined);
    return new Response(null, { status: 500 });
  }
}
