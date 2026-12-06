import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

export async function getOwnerBankQuestions({ db, company }: CompanyContext) {
  const rows = await readRows<{ id: string; booking_date: string; counterparty: string | null; reference: string | null; amount: string }>((from, to) =>
    db.from("bank_lines").select("id,booking_date,counterparty,reference,amount::text")
      .eq("company_id", company.id).eq("status", "waiting_owner")
      .order("booking_date", { ascending: false }).order("id").range(from, to));
  return rows.map((row) => ({ ...row, amount: toCents(row.amount) }));
}
