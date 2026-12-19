"use server";

// Saves "Ndrysho" (#214): the corrected answer replaces the AI draft's lines, and the draft waits for "Po".
// The browser sends only what the form asks. The company, the description, the supplier and the document
// are read from the draft itself, so a change can't lose the document or move the draft to another company.
// save_draft checks the rights and marks the draft as changed; the lines are built by savePlainDraft.
import { createClient } from "../../lib/supabase/server";
import { savePlainDraft } from "../ledger";
import type { ActionResult } from "../ledger/errors";
import { parseDraftId } from "../ledger/schema";
import { isChangeable } from "./change";

type Saved = { description: string; company_id: string; partner_id: string | null; document_id: string | null; unbalanced_reason: string | null; rates?: unknown; line_items?: unknown };

export async function changeDraft(input: unknown): Promise<ActionResult<{ draftId: string }>> {
  const parsed = parseDraftId(input);
  if (!parsed.ok) return parsed;
  const { entryDate, categoryId, amount, vatCodeId, paidBy } = input as Record<string, unknown>;
  let draft: Saved | null;
  try {
    const db = await createClient();
    const { data, error } = await db.from("entry_drafts").select("description,company_id,partner_id,document_id,unbalanced_reason,rates:ai_fields->fields->totals_by_rate,line_items:ai_fields->fields->line_items")
      .eq("id", parsed.data.draftId).eq("source", "ai").maybeSingle();
    if (error) return { ok: false, code: "failed" };
    draft = data as Saved | null;
  } catch {
    return { ok: false, code: "failed" };
  }
  // An unknown draft and a draft of another company look the same, as in the database.
  if (!draft) return { ok: false, code: "KX006" };
  if (!isChangeable(draft.unbalanced_reason, [], draft.rates, draft.line_items)) return { ok: false, code: "invalid" };
  return savePlainDraft({
    id: parsed.data.draftId, companyId: draft.company_id, description: draft.description,
    partnerId: draft.partner_id, documentId: draft.document_id,
    entryDate, categoryId, amount, vatCodeId, paidBy,
  });
}
