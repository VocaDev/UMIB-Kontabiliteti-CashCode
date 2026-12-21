"use server";
import { revalidatePath } from "next/cache";
import { resolveBusinessPeriod } from "../periods/queries";
import { parseDateInput } from "../../components/ui/postingDate";
import { todayInKosovo } from "../invoices/payment";
import { zReportData } from "./queries";
import { RATE_CODES, zPreview, type ZInput } from "./calc";
import { fromDbError } from "../ledger/errors";

export async function bookZReport(companyId: string, input: ZInput) {
  try {
    const context = await resolveBusinessPeriod();
    if (context.status !== "ready" || context.company.id !== companyId || context.role === "owner") return "KX006" as const;
    const date = parseDateInput(input.date);
    if (!date || date > todayInKosovo() || !Array.isArray(input.sales) || input.sales.length > RATE_CODES.length ||
      input.sales.some((row) => row.rate_code !== null && !RATE_CODES.includes(row.rate_code))) return "KX007" as const;
    const data = await zReportData(context);
    const preview = zPreview({ ...input, date }, context.company.vat_registered, data.rates);
    if (!preview || !preview.balanced) return "KX001" as const;
    if (!data.revenue.some((a) => a.id === input.revenueId)) return "KX003" as const;
    const { error } = await context.db.rpc("book_z_report", {
      p_company_id: companyId, p_report_date: date, p_cash: input.cash, p_card: input.card,
      p_sales: input.sales, p_revenue_account_id: input.revenueId,
    });
    if (error) return fromDbError(error);
    for (const path of ["/daily-till", "/journal", "/vat", "/month", "/business-summary", "/sales"]) revalidatePath(path);
    return "ok" as const;
  } catch { return "failed" as const; }
}
