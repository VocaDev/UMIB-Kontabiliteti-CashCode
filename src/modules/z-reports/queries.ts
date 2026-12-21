import { readRows } from "../../lib/supabase/read";
import type { PeriodContext } from "../periods/queries";
import type { RateRow } from "./calc";

export async function zReportData({ db, company }: PeriodContext) {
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
