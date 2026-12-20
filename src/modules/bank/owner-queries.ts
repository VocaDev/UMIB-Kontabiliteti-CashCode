import { toCents } from "../../lib/money";
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

type WaitingRow = { id: string; booking_date: string; counterparty: string | null; reference: string | null; amount: string;
  bank_line_questions: { question: string; asked_by: string }[] };

/** The lines the accountant asked about (#355) that wait for an answer, with the question that waits. */
export async function getOwnerBankQuestions({ db, company }: CompanyContext) {
  const rows = await readRows<WaitingRow>((from, to) => db.from("bank_lines")
    .select("id,booking_date,counterparty,reference,amount::text,bank_line_questions!inner(question,asked_by)")
    .eq("company_id", company.id).eq("status", "waiting_owner")
    // The newest question of a line that waits is the one without an answer.
    .order("asked_at", { referencedTable: "bank_line_questions", ascending: false })
    .order("booking_date", { ascending: false }).order("id").range(from, to)
    .overrideTypes<WaitingRow[], { merge: false }>());
  return rows.map(({ bank_line_questions: [latest], ...row }) =>
    ({ ...row, amount: toCents(row.amount), question: latest.question, askedBy: latest.asked_by }));
}
export type OwnerBankQuestion = Awaited<ReturnType<typeof getOwnerBankQuestions>>[number];

/** How many bank lines aren't matched yet, whatever their month. */
export async function countOpenBankLines({ db, company }: CompanyContext): Promise<number> {
  const { count, error } = await db.from("bank_lines").select("id", { count: "exact", head: true })
    .eq("company_id", company.id).neq("status", "reconciled");
  if (error) throw error;
  return count ?? 0;
}
