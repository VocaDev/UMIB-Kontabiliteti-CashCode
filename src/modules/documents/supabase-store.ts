// The documents store on the database (#108): reads through RLS as the signed-in user (no
// service key), upload step 2 through add_document, and "Po" through the ledger's postDraft.
// Amounts are read as text and added up in cents, never as floats.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { createClient } from "../../lib/supabase/server";
import { fromCents, toCents } from "../../lib/money";
import { postDraft } from "../ledger";
import type { AddResult, DocumentsStore } from "./store";
import type { DocumentItem, DraftCard, DraftGroup } from "./types";

/** How many documents the page lists, newest first. */
const LIST_LIMIT = 50;

type DocumentRow = { id: string; company_id: string; file_name: string; mime_type: string; size_bytes: number; status: DocumentItem["status"]; created_at: string };
type DraftRow = {
  id: string;
  company_id: string;
  document_id: string | null;
  entry_date: string;
  description: string;
  question: string | null;
  changed: boolean;
  reason: string | null;
  grp: DraftGroup;
  partner: { name: string } | null;
  lines: { debit: string; credit: string; vat_role: string | null; confidence: string | null }[];
};

/** One draft as the card shows it: the total is the sum of the debits; the confidence is the least sure line. */
export function toCard(d: DraftRow): DraftCard {
  const total = d.lines.reduce((sum, l) => sum + toCents(l.debit), BigInt(0));
  // The VAT is the tax lines: on the debit side for a purchase, on the credit side for a sale.
  const vat = d.lines.filter((l) => l.vat_role === "tax").reduce((sum, l) => sum + toCents(l.debit) + toCents(l.credit), BigInt(0));
  const sure = d.lines.map((l) => l.confidence).filter((c): c is string => c !== null).map(Number);
  return {
    id: d.id,
    companyId: d.company_id,
    documentId: d.document_id,
    partnerName: d.partner?.name ?? d.description,
    amount: fromCents(total),
    vat: vat > BigInt(0) ? fromCents(vat) : null,
    entryDate: d.entry_date,
    question: d.question,
    changed: d.changed,
    reason: d.reason ?? "",
    confidence: sure.length ? Math.round(Math.min(...sure) * 100) : null,
    grp: d.grp,
    hasLines: d.lines.length > 0,
  };
}

/** What add_document's errors mean (see its comment in the migration). */
export function addError(error: { code?: string; message?: string }): AddResult {
  if (error.code === "23505") return { ok: false, code: "duplicate" };
  if (error.code === "23514") return { ok: false, code: "fileType" };
  if (error.code === "P0002" || /\bKX006\b/.test(error.message ?? "")) return { ok: false, code: "notFound" };
  throw new Error(`add_document failed (${error.code ?? "unknown"})`);
}

export function createSupabaseStore({ client = createClient } = {}): DocumentsStore {
  async function role(companyId: string) {
    const db = await client();
    const { data, error } = await db.rpc("company_role", { p_company_id: companyId });
    if (error) throw new Error(`company_role failed (${error.code})`);
    return typeof data === "string" ? data : null;
  }

  return {
    async listDocuments(companyId) {
      const db = await client();
      const { data, error } = await db
        .from("documents")
        .select("id, company_id, file_name, mime_type, size_bytes, status, created_at")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(LIST_LIMIT);
      if (error) throw new Error(`documents read failed (${error.code})`);
      return ((data ?? []) as DocumentRow[]).map((d) => ({
        id: d.id,
        companyId: d.company_id,
        fileName: d.file_name,
        mimeType: d.mime_type,
        sizeBytes: Number(d.size_bytes),
        status: d.status,
        uploadedAt: d.created_at,
      }));
    },

    async listQuestions(companyId) {
      const db = await client();
      const { data, error } = await db
        .from("entry_drafts")
        .select(
          "id, company_id, document_id, entry_date, description, question, changed, reason, grp, partner:partners(name), lines:entry_draft_lines(debit::text, credit::text, vat_role, confidence::text)",
        )
        .eq("company_id", companyId)
        .eq("status", "draft")
        .eq("source", "ai")
        .in("grp", ["decide", "ask_owner"])
        .order("created_at", { ascending: false });
      if (error) throw new Error(`drafts read failed (${error.code})`);
      return ((data ?? []) as unknown as DraftRow[]).map(toCard);
    },


    async prepareUpload(companyId) {
      if (!(await role(companyId))) return null;
      const id = crypto.randomUUID();
      return { id, target: { bucket: "documents", path: `${companyId}/${id}` } };
    },

    async addDocument(doc) {
      const db = await client();
      const { error } = await db.rpc("add_document", {
        p_company_id: doc.companyId,
        p_document_id: doc.id,
        p_file_name: doc.fileName,
        p_file_sha256: doc.fileSha256,
      });
      return error ? addError(error) : { ok: true };
    },

    async postDraft(draftId) {
      // post_draft checks the role and the draft's company itself.
      return postDraft({ draftId });
    },
  };
}

export const supabaseStore = createSupabaseStore();
