import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";
import { Z_REPORT } from "../documents/change";
import { readTotals, type RateRow, type ReadZ } from "./calc";

export async function zReportData({ db, company }: Pick<CompanyContext, "db" | "company">) {
  const [accounts, posting, rates, reports] = await Promise.all([
    readRows<{ id: string; code: string; name_sq: string; name_en: string | null; type: string; is_postable: boolean; is_active: boolean }>((from,to) =>
      db.from("accounts").select("id,code,name_sq,name_en,type,is_postable,is_active").eq("company_id",company.id).order("code").range(from,to)),
    db.from("posting_accounts").select("purpose,account_id").eq("company_id",company.id),
    db.from("vat_rates").select("code,rate::text,valid_from,valid_to").overrideTypes<RateRow[],{merge:false}>(),
    readRows<{ id: string; report_date: string; cash: string; card: string; net_total: string; vat_total: string; entry_id: string }>((from,to) =>
      db.from("z_reports").select("id,report_date,cash::text,card::text,net_total::text,vat_total::text,entry_id").eq("company_id",company.id).order("report_date",{ascending:false}).order("id").range(from,to)),
  ]);
  if (posting.error || rates.error) throw posting.error ?? rates.error;
  const postingCode = (purpose: string) => accounts.find((a) => a.id === posting.data?.find((p) => p.purpose === purpose)?.account_id)?.code ?? "";
  return { revenue: accounts.filter((a) => a.type === "revenue" && a.is_postable && a.is_active), rates: rates.data ?? [], reports,
    posting: { cash: postingCode("cash"), card: postingCode("bank"), vat: postingCode("vat_output") } };
}

/** What the AI read on a Z report that waits: the form starts from it. Null for any other draft. */
export async function getZReportToBook(context: CompanyContext, draftId: string): Promise<{ read: ReadZ; data: Awaited<ReturnType<typeof zReportData>> } | null> {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(draftId)) return null;
  const { data: draft, error } = await context.db.from("entry_drafts").select("entry_date,document_id,totals:ai_fields->fields->totals_by_rate,gross:ai_fields->fields->>total_gross")
    .eq("company_id", context.company.id).eq("id", draftId).eq("source", "ai").eq("status", "draft").eq("unbalanced_reason", Z_REPORT).maybeSingle();
  if (error) throw error;
  if (!draft?.document_id) return null;
  const data = await zReportData(context);
  return { data, read: { date: draft.entry_date, documentId: draft.document_id,
    gross: readTotals(draft.totals, draft.gross, draft.entry_date, context.company.vat_registered, data.rates) } };
}
