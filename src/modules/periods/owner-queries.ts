import { optionalRows } from "../../lib/supabase/optional-rows";
import type { PdfJob } from "../exports/pdf";
import type { PeriodContext } from "./queries";

type Month = { year: number; month: number; status: "open" | "sealed"; sealed_at: string | null };
type Report = {
  id: string; period_id: string; year: number; month: number; note: string | null;
  sent_by_name: string | null; sent_at: string; pdf_job_id: string;
};
export type MonthReport = Report & { pdfStatus: PdfJob["status"] | undefined };

export async function getMonthStrip({ db, company, period }: PeriodContext): Promise<Month[]> {
  const { data, error } = await db.from("periods").select("year,month,status,sealed_at")
    .eq("company_id", company.id).eq("year", period.year);
  if (error) throw error;
  return Array.from({ length: 12 }, (_, i) => (data as Month[] | null)?.find(({ month }) => month === i + 1)
    ?? { year: period.year, month: i + 1, status: "open", sealed_at: null });
}

export async function getMonthReports({ db, company }: PeriodContext, limit?: number): Promise<MonthReport[]> {
  const reports = optionalRows<Report>(await db.rpc("list_month_reports", { p_company_id: company.id })).slice(0, limit);
  if (!reports.length) return [];
  const ids = [...new Set(reports.map(({ pdf_job_id }) => pdf_job_id))];
  const { data, error } = await db.from("jobs").select("id,status").eq("company_id", company.id)
    .eq("type", "export_pdf").eq("export_kind", "reports").in("id", ids);
  if (error) throw error;
  const status = new Map((data as Pick<PdfJob, "id" | "status">[] | null)?.map(({ id, status }) => [id, status]));
  return reports.map((report) => ({ ...report, pdfStatus: status.get(report.pdf_job_id) }));
}
