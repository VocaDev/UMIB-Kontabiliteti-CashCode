import { downloadPdf } from "@/modules/exports/pdf";

// GET: a done PDF of the open company, through a signed link that works for 60 seconds (#125).
export async function GET(_request: Request, { params }: RouteContext<"/api/export/pdf/[jobId]">) {
  return downloadPdf((await params).jobId);
}
