"use server";

// MOCK ONLY: stand-ins for savePlainDraft and postDraft of src/modules/ledger, with the same
// inputs, results and error codes, until save_draft is in the database (#149) and the pages know
// the user's company (#109). Nothing reaches
// the books: the drafts stay in memory. Delete this file when the pages import from
// @/modules/ledger. Relative imports, so the tests can load it (vitest has no "@/" alias).
import { createClient } from "../../lib/supabase/server";
import { mockDrafts, mockFormData } from "./mock-data";
import { PROBLEM_CODE, checkPlainDraft, type ActionResult, type PlainDraftInput } from "./plain-draft";

async function asUser<T>(work: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) return { ok: false, code: "signedOut" };
    return await work();
  } catch (error) {
    console.error("ledger action (mock) failed", error);
    return { ok: false, code: "failed" };
  }
}

export async function savePlainDraftMock(input: PlainDraftInput): Promise<ActionResult<{ draftId: string }>> {
  return asUser(async () => {
    if (!input.description?.trim()) return { ok: false, code: "invalid" };
    const checked = checkPlainDraft(input, mockFormData(input.companyId));
    if (!checked.ok) return { ok: false, code: PROBLEM_CODE[checked.problem] };
    if (checked.date.kind === "invalid") return { ok: false, code: "KX005" };
    // As save_draft: an id replaces that draft while it is still a draft, KX010 once posted.
    if (input.id && mockDrafts.get(input.id)?.status === "posted") return { ok: false, code: "KX010" };
    const id = input.id ?? crypto.randomUUID();
    mockDrafts.set(id, { ...input, id, entryDate: checked.date.date, status: "draft" });
    return { ok: true, data: { draftId: id } };
  });
}

export async function postDraftMock(input: { draftId: string }): Promise<ActionResult<{ entryId: string }>> {
  return asUser(async () => {
    const draft = mockDrafts.get(input.draftId);
    if (!draft) return { ok: false, code: "invalid" };
    if (draft.status === "posted") return { ok: false, code: "KX010" };
    draft.status = "posted";
    return { ok: true, data: { entryId: crypto.randomUUID() } };
  });
}
