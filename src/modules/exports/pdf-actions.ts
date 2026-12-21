"use server";

// "PDF" on Raportet, on a posted invoice (#125), beside the VAT books on Muaji (#353) and the annual
// statements (#238): queue an export_pdf job as the user, wake the worker,
// and come back to the same page with ?pdf=<job id>, where the page shows how the PDF is doing.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { after } from "next/server";
import { redirect } from "next/navigation";
import { wakeWorker } from "../ai/wake";
import { SIGN_IN_PATH } from "../tenancy/home";
import { resolveCompany } from "../tenancy/queries";
import { PDF_KINDS } from "./pdf";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// The only pages the form may send the user back to.
const BACK = /^\/((?:business-reports|reports)(?:\/official)?|import-export|month|sales\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export async function requestPdf(form: FormData): Promise<void> {
  const kind = PDF_KINDS.find((value) => value === form.get("kind"));
  const target = form.get("target");
  const back = form.get("back");
  if (typeof back !== "string" || !BACK.test(back)) redirect("/business-reports");
  if (!kind || typeof target !== "string" || !UUID.test(target)) {
    redirect(`${back}?pdf=failed`);
  }

  let job: string | null = null;
  let signedOut = false;
  try {
    const context = await resolveCompany();
    signedOut = context.status === "signedOut";
    if (context.status === "ready") {
      // The database checks the membership, the month or the posted invoice, and returns the same job
      // while one is still waiting, so a double click makes one PDF.
      const { data, error } = await context.db.rpc("request_export_pdf",
        { p_company_id: context.company.id, p_kind: kind, p_target_id: target });
      if (!error && typeof data === "string") job = data;
    }
  } catch (error) {
    // Only the error's name reaches the log.
    console.error("PDF request failed", error instanceof Error ? error.name : "unknown");
  }
  if (signedOut) redirect(SIGN_IN_PATH);
  if (!job) redirect(`${back}?pdf=failed`);
  after(() => wakeWorker());
  redirect(`${back}?pdf=${job}`);
}
