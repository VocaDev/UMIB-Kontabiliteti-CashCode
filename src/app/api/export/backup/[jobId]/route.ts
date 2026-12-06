import { downloadBackup } from "@/modules/exports/backup";

// GET: a done backup of the open company, for its admin, through a 60-second signed link (#128).
export async function GET(_request: Request, { params }: RouteContext<"/api/export/backup/[jobId]">) {
  return downloadBackup((await params).jobId);
}
