// What "Lësho faturë" (#157, B11) needs: the company's customers, its sale categories, the VAT rates valid
// today, and which months are open. Read as the signed-in user, through RLS.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { readRows } from "../../lib/supabase/read";
import { getPlainFormData } from "../ledger/queries";
import type { CompanyContext } from "../tenancy/queries";
import { ISSUE_RATE_CODES } from "./issue";

export async function getIssueFormData(context: CompanyContext) {
  const { db, company } = context;
  const [plain, customers, rates] = await Promise.all([
    getPlainFormData(context, ["out"]),
    readRows<{ id: string; name: string }>((from, to) => db.from("partners").select("id,name")
      .eq("company_id", company.id).in("kind", ["customer", "both"]).order("name").order("id").range(from, to)),
    readRows<{ code: string; rate: string; valid_from: string; valid_to: string | null }>((from, to) => db.from("vat_rates")
      .select("code,rate::text,valid_from,valid_to").in("code", [...ISSUE_RATE_CODES]).order("valid_from").range(from, to)),
  ]);
  const today = plain.posting.today;
  // The rate valid today per code, for the totals the form shows. The server uses the rate of the issue date.
  const rateNow = new Map<string, string>();
  for (const r of rates) if (r.valid_from <= today && (r.valid_to === null || r.valid_to >= today)) rateNow.set(r.code, r.rate);
  return {
    companyId: company.id,
    vatRegistered: company.vat_registered,
    customers,
    categories: plain.categories,
    rates: ISSUE_RATE_CODES.filter((code) => rateNow.has(code)).map((code) => ({ code, rate: rateNow.get(code)! })),
    posting: plain.posting,
  };
}

export type IssueFormData = Awaited<ReturnType<typeof getIssueFormData>>;
