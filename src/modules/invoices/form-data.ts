import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

export type SalesAccount = { id: string; name_sq: string; name_en: string | null };
type Customer = { id: string; name: string; nui: string | null };
export type InvoiceRate = { id: string; code: string; rate: string; label_sq: string; label_en: string };

export function salesAccounts({ db, company }: CompanyContext) {
  return db.from("accounts").select("id,name_sq,name_en").eq("company_id", company.id)
    .eq("type", "revenue").eq("is_active", true).eq("is_postable", true);
}

export function salesCustomers({ db, company }: CompanyContext) {
  return db.from("partners").select("id,name,nui").eq("company_id", company.id).in("kind", ["customer", "both"]);
}

export async function invoiceRates({ db, company }: CompanyContext, date: string) {
  if (!company.vat_registered) return [];
  const { data, error } = await db.from("vat_rates").select("id,code,rate::text,label_sq,label_en")
    .lte("valid_from", date).or(`valid_to.is.null,valid_to.gte.${date}`)
    .order("valid_from", { ascending: false }).order("id").overrideTypes<InvoiceRate[], { merge: false }>();
  if (error) throw error;
  const current = new Map<string, InvoiceRate>();
  for (const rate of data) if (!current.has(rate.code)) current.set(rate.code, rate);
  return [...current.values()];
}

export function invoiceFormData(context: CompanyContext, date: string) {
  return Promise.all([
    readRows<Customer>((from, to) => salesCustomers(context).order("name").order("id").range(from, to)),
    readRows<SalesAccount>((from, to) => salesAccounts(context).order("code").order("id").range(from, to)),
    invoiceRates(context, date),
  ]);
}

type InvoiceLine = { line_no: number; description: string; quantity: string; unit_price: string;
  vat_rate_id: string | null; net: string; vat: string };
export type SalesInvoice = {
  id: string; number: string; issue_date: string; due_date: string | null; status: "draft" | "posted";
  partner_id: string; partner: Customer & { kind: string }; net_total: string; vat_total: string; gross_total: string;
  invoice_lines: InvoiceLine[];
};

export async function readSalesInvoice({ db, company }: CompanyContext, id: string) {
  const { data, error } = await db.from("invoices")
    .select("id,number,issue_date,due_date,status,partner_id,net_total::text,vat_total::text,gross_total::text,partner:partners!inner(id,name,nui,kind),invoice_lines(line_no,description,quantity::text,unit_price::text,vat_rate_id,net::text,vat::text)")
    .eq("company_id", company.id).eq("kind", "sales").eq("id", id).order("line_no", { referencedTable: "invoice_lines" })
    .maybeSingle().overrideTypes<SalesInvoice, { merge: false }>();
  if (error) throw error;
  return data;
}
