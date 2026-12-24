// The documents store on the database (#108): reads through RLS as the signed-in user (no
// service key), upload step 2 through add_document, and "Po" through the ledger's postDraft.
// Amounts are read as text and added up in cents, never as floats.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { createClient } from "../../lib/supabase/server";
import { fromCents, toCents } from "../../lib/money";
import { postDraft, rejectDraft } from "../ledger";
import { isChangeable, Z_REPORT } from "./change";
import { readFailures } from "./failure";
import { DRAFT_REQUESTS, draftQuestions, type DraftRequestRow } from "./questions";
import type { AddResult, DocumentsStore } from "./store";
import type { DocumentItem, DraftCard, DraftGroup, DraftWarning, PastEntry, VatRateCode } from "./types";

/** How many documents the page lists, newest first. */
const LIST_LIMIT = 50;

type DocumentRow = { id: string; company_id: string; file_name: string; mime_type: string; size_bytes: number; status: DocumentItem["status"]; created_at: string };
export type DraftRow = {
  id: string;
  company_id: string;
  document_id: string | null;
  entry_date: string;
  description: string;
  question: string | null;
  changed: boolean;
  reason: string | null;
  unbalanced_reason?: string | null;
  /** The VAT summary the AI read (ai_fields.fields.totals_by_rate), to count its rates. */
  rates?: unknown;
  /** The bill's lines the AI read (ai_fields.fields.line_items): their rates count too. */
  line_items?: unknown;
  grp: DraftGroup;
  partner: { name: string } | null;
  lines: {
    line_no?: number;
    debit: string;
    credit?: string;
    confidence: string | null;
    account?: { code: string; name_sq: string; name_en: string | null } | null;
    vat?: { code: string } | null;
  }[];
  /** The questions to the owner about it (#389). */
  requests?: DraftRequestRow[] | null;
};

/** The columns of a draft card, for every read of drafts (Dokumentet, Për miratim). */
export const DRAFT_SELECT =
  "id, company_id, document_id, entry_date, description, question, changed, reason, unbalanced_reason, grp, " +
  "rates:ai_fields->fields->totals_by_rate, line_items:ai_fields->fields->line_items, partner:partners(name), " +
  "lines:entry_draft_lines(line_no, debit::text, credit::text, confidence::text, account:accounts(code, name_sq, name_en), vat:vat_codes(code)), " +
  DRAFT_REQUESTS;

/** What draft_check returns for a draft (20261208100000_draft_replies.sql). */
export type DraftCheck = { warnings: DraftWarning[]; lastEntries: PastEntry[] };

const RATES: readonly string[] = ["standard", "reduced", "zero", "exempt"] satisfies VatRateCode[];
const text = (v: unknown) => (typeof v === "string" ? v : null);
const rate = (v: unknown) => (typeof v === "string" && RATES.includes(v) ? (v as VatRateCode) : null);

/** Reads draft_check's answer. A warning of an unknown code or shape is left out, never shown half. */
export function parseCheck(data: unknown): DraftCheck {
  const o = (data ?? {}) as { warnings?: unknown; last_entries?: unknown };
  const warnings: DraftWarning[] = [];
  for (const w of Array.isArray(o.warnings) ? (o.warnings as Record<string, unknown>[]) : []) {
    if (w.code === "duplicate") warnings.push({ code: "duplicate", entryNo: text(w.entry_no), entryDate: text(w.entry_date) });
    else if (w.code === "vat_rate" && text(w.category) && Array.isArray(w.found)) {
      const found = w.found.map(rate).filter((r): r is VatRateCode => r !== null);
      if (found.length) warnings.push({ code: "vat_rate", category: text(w.category)!, expected: rate(w.expected), found });
    } else if (w.code === "no_nui" && text(w.supplier)) warnings.push({ code: "no_nui", supplier: text(w.supplier)! });
    else if (w.code === "unusual_amount" && text(w.total) && text(w.usual))
      warnings.push({ code: "unusual_amount", total: text(w.total)!, usual: text(w.usual)! });
  }
  const lastEntries = (Array.isArray(o.last_entries) ? (o.last_entries as Record<string, unknown>[]) : [])
    .filter((e) => text(e.entry_no) && text(e.entry_date) && text(e.total))
    .map((e) => ({
      entryNo: text(e.entry_no)!,
      entryDate: text(e.entry_date)!,
      total: text(e.total)!,
      accountCode: text(e.account_code),
      accountNameSq: text(e.account_name_sq),
      accountNameEn: text(e.account_name_en),
    }));
  return { warnings, lastEntries };
}

/** One draft as the card shows it: the total is the sum of the debits; the confidence is the least sure line. */
export function toCard(d: DraftRow, check: DraftCheck = { warnings: [], lastEntries: [] }): DraftCard {
  const total = d.lines.reduce((sum, l) => sum + toCents(l.debit), BigInt(0));
  const asked = draftQuestions(d.requests);
  const sure = d.lines.map((l) => l.confidence).filter((c): c is string => c !== null).map(Number);
  return {
    id: d.id,
    companyId: d.company_id,
    documentId: d.document_id,
    partnerName: d.partner?.name ?? d.description,
    amount: fromCents(total),
    entryDate: d.entry_date,
    question: d.question,
    changed: d.changed,
    reason: d.reason ?? "",
    confidence: sure.length ? Math.round(Math.min(...sure) * 100) : null,
    grp: d.grp,
    hasLines: d.lines.length > 0,
    ...(d.unbalanced_reason === Z_REPORT && { zReport: true as const }),
    canChange: isChangeable(d.unbalanced_reason, d.lines.map((l) => l.vat?.code ?? null), d.rates, d.line_items),
    lines: [...d.lines]
      .sort((a, b) => (a.line_no ?? 0) - (b.line_no ?? 0))
      .map((l) => ({
        accountCode: l.account?.code ?? "",
        accountNameSq: l.account?.name_sq ?? "",
        accountNameEn: l.account?.name_en ?? null,
        debit: l.debit,
        credit: l.credit ?? "0.00",
        vatCode: l.vat?.code ?? null,
      })),
    warnings: check.warnings,
    lastEntries: check.lastEntries,
    ...(asked.length ? { asked } : {}),
  };
}

/** What add_document's errors mean (see its comment in the migration). */
export function addError(error: { code?: string; message?: string }): Extract<AddResult, { ok: false }> {
  if (error.code === "23505") return { ok: false, code: "duplicate" };
  if (error.code === "23514") return { ok: false, code: "fileType" };
  if (error.code === "P0002" || /\bKX006\b/.test(error.message ?? "")) return { ok: false, code: "notFound" };
  // KX023: the user's limit of uploads per hour (rate_limit in the database, #231).
  if (/\bKX023\b/.test(error.message ?? "")) return { ok: false, code: "tooMany" };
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
      const rows = (data ?? []) as DocumentRow[];
      const failures = await readFailures(db, rows);
      return rows.map((d) => ({
        id: d.id,
        companyId: d.company_id,
        fileName: d.file_name,
        mimeType: d.mime_type,
        sizeBytes: Number(d.size_bytes),
        status: d.status,
        uploadedAt: d.created_at,
        ...(failures.has(d.id) ? { failure: failures.get(d.id) } : {}),
      }));
    },

    async listQuestions(companyId) {
      const db = await client();
      const { data, error } = await db
        .from("entry_drafts")
        .select(DRAFT_SELECT)
        .eq("company_id", companyId)
        .eq("status", "draft")
        .eq("source", "ai")
        // Every group, "safe" too (#356): a remembered supplier's bill still waits for a person's "Po".
        .in("grp", ["safe", "decide", "ask_owner"])
        .order("created_at", { ascending: false });
      if (error) throw new Error(`drafts read failed (${error.code})`);
      const rows = (data ?? []) as unknown as DraftRow[];
      // draft_check runs as the user too: the warnings and "Pse?" of each draft.
      const checks = await Promise.all(
        rows.map(async (row) => {
          const check = await db.rpc("draft_check", { p_draft_id: row.id });
          if (check.error) throw new Error(`draft_check failed (${check.error.code})`);
          return parseCheck(check.data);
        }),
      );
      return rows.map((row, i) => toCard(row, checks[i]));
    },


    async prepareUpload(companyId) {
      if (!(await role(companyId))) return null;
      const id = crypto.randomUUID();
      return { id, target: { bucket: "documents", path: `${companyId}/${id}` } };
    },

    async addDocument(doc) {
      const db = await client();
      const { data, error } = await db.rpc("add_document", {
        p_company_id: doc.companyId,
        p_document_id: doc.id,
        p_file_name: doc.fileName,
        p_file_sha256: doc.fileSha256,
      });
      if (error) return addError(error);
      // The same file as a document that failed gives back that document, which is read again.
      return { ok: true, documentId: typeof data === "string" ? data : doc.id };
    },

    async retryDocument(documentId) {
      const db = await client();
      const { error } = await db.rpc("retry_document", { p_document_id: documentId });
      if (!error) return { ok: true };
      if (/\bKX006\b/.test(error.message ?? "")) return { ok: false, code: "notFound" };
      if (/\bKX010\b/.test(error.message ?? "")) return { ok: false, code: "notFailed" };
      throw new Error(`retry_document failed (${error.code ?? "unknown"})`);
    },

    async postDraft(draftId) {
      // post_draft checks the role and the draft's company itself.
      return postDraft({ draftId });
    },

    async rejectDraft(draftId) {
      // reject_draft checks the role (owner, admin, accountant) and the draft's company itself.
      return rejectDraft({ draftId });
    },
  };
}

export const supabaseStore = createSupabaseStore();
