import { optionalRows } from "../../lib/supabase/optional-rows";
import { readRows } from "../../lib/supabase/read";
import type { CompanyContext } from "../tenancy/queries";

export type DocumentRequest = {
  id: string; kind: "invoice" | "receipt" | "bank_statement" | "other"; note: string | null;
  month: string | null; due_date: string | null; status: "open" | "fulfilled";
  /** The owner's answer in words (#389), and the draft the question is about. */
  answer: string | null; draft_id: string | null;
  created_at: string; last_reminded_at: string | null;
};

export async function getDocumentRequests({ db, company }: CompanyContext): Promise<DocumentRequest[]> {
  const byStatus = (status: DocumentRequest["status"]) => db.from("document_requests")
    .select("id,kind,note,month,due_date,status,created_at,last_reminded_at,answer,draft_id")
    .eq("company_id", company.id).eq("status", status);
  const [open, fulfilled] = await Promise.all([
    readRows<DocumentRequest>(async (from, to) => ({
      data: optionalRows<DocumentRequest>(await byStatus("open").order("created_at", { ascending: false })
        .order("id").range(from, to)),
      error: null,
    })),
    byStatus("fulfilled").order("fulfilled_at", { ascending: false }).order("id").limit(5),
  ]);
  return [...open, ...optionalRows<DocumentRequest>(fulfilled)];
}
