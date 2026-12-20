import { cache } from "react";
import { readRows } from "../../lib/supabase/read";
import { resolveCompany } from "../tenancy/queries";
import type { DocumentStatus } from "./types";

type InboxRow = {
  id: string; company_id: string; file_name: string; status: DocumentStatus; created_at: string;
  drafts: { id: string; entry_id: string | null }[];
};
type InboxCompany = { id: string; name: string };

export const inboxStatuses = ["reading", "waiting", "done", "rejected"] as const;

export function groupInbox(companies: InboxCompany[], rows: InboxRow[]) {
  const byCompany = new Map(companies.map((company) => [company.id, { company, documents: [] as InboxRow[] }]));
  for (const row of rows) byCompany.get(row.company_id)?.documents.push(row);
  return [...byCompany.values()].filter(({ documents }) => documents.length > 0);
}

const inboxContext = cache(async () => {
  const session = await resolveCompany();
  if (session.status !== "ready") return null;
  const companies = session.memberships.filter(({ role }) => role !== "owner").map(({ company }) => company);
  return { db: session.db, companies };
});

const inboxColumns = "id,company_id,file_name,status,created_at,drafts:entry_drafts!entry_drafts_document_id_company_id_fkey(id,entry_id)";

export async function getAccountantInbox() {
  const context = await inboxContext();
  if (!context) return [];
  const { db, companies } = context;
  const rows = await Promise.all(companies.map(({ id }) => readRows<InboxRow>((from, to) => db
    .from("documents").select(inboxColumns).eq("company_id", id)
    .order("created_at", { ascending: false }).order("id").range(from, to)
    .overrideTypes<InboxRow[], { merge: false }>())));
  return groupInbox(companies, rows.flat());
}

export async function getInboxBadge() {
  const context = await inboxContext();
  if (!context) return 0;
  const { db, companies } = context;
  const counts = await Promise.all(companies.map(async ({ id }) => {
    const { count, error } = await db.from("documents").select("id", { count: "exact", head: true }).eq("company_id", id);
    if (error) throw error;
    return count ?? 0;
  }));
  return counts.reduce((sum, count) => sum + count, 0);
}

export async function getInboxDocument(companyId: string, documentId: string) {
  const context = await inboxContext();
  const company = context?.companies.find(({ id }) => id === companyId);
  if (!context || !company) return null;
  const { db } = context;
  const { data: document, error } = await db.from("documents").select("id,file_name,status,created_at")
    .eq("company_id", company.id).eq("id", documentId).maybeSingle();
  if (error) throw error;
  if (!document) return null;

  const { data: drafts, error: draftError } = await db.from("entry_drafts").select("id,entry_id,entry_date,description,status")
    .eq("company_id", company.id).eq("document_id", document.id).order("created_at", { ascending: false }).order("id");
  if (draftError) throw draftError;
  const { data: entries, error: entryError } = await db.from("journal_entries").select("id,entry_date,entry_no,description")
    .eq("company_id", company.id).eq("document_id", document.id).order("seq", { ascending: false });
  if (entryError) throw entryError;
  return { company, document, drafts: drafts ?? [], entries: entries ?? [] };
}
