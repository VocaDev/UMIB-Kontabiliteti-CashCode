import { cache } from "react";
import { readRows } from "../../lib/supabase/read";
import { resolveCompany } from "../tenancy/queries";
import { readFailures } from "./failure";
import type { DocumentStatus } from "./types";

type InboxRow = {
  id: string; company_id: string; file_name: string; status: DocumentStatus; created_at: string;
  drafts: { id: string; entry_id: string | null }[];
  /** The reading job's error code of a document the AI couldn't read (#389). */
  failure?: string;
};
type InboxCompany = { id: string; name: string };

/** What the inbox shows and filters by: "failed" is a rejected document the AI couldn't read. */
export const inboxStatuses = ["failed", "reading", "waiting", "done", "rejected"] as const;
export type InboxStatus = (typeof inboxStatuses)[number];
export const inboxStatus = (row: { status: DocumentStatus; failure?: string }): InboxStatus => (row.failure ? "failed" : row.status);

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
  const all = rows.flat();
  const failures = await readFailures(db, all);
  return groupInbox(companies, all.map((row) => (failures.has(row.id) ? { ...row, failure: failures.get(row.id) } : row)));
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
  const failure = (await readFailures(db, [document])).get(document.id) ?? null;
  return { company, document, failure, drafts: drafts ?? [], entries: entries ?? [] };
}
