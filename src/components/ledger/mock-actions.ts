"use server";

// MOCK ONLY, until #116 is merged: stand-ins for saveDraft and postDraft of src/modules/ledger,
// with the same steps (the user, the checks, the work, { ok } or a code). Nothing reaches the
// books: the drafts stay in memory. Delete this file when the pages use src/modules/ledger.
// Relative imports, so the tests can load this file (vitest has no "@/" alias).
import { createClient } from "../../lib/supabase/server";
import { mockDrafts, mockFormData } from "./mock-data";
import { checkPlainDraft, type DraftResult, type PlainDraftInput, type PostResult } from "./plain-draft";

async function signedIn(): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return !!data.user;
}

export async function saveDraftMock(input: PlainDraftInput): Promise<DraftResult> {
  try {
    if (!(await signedIn())) return { ok: false, code: "signedOut" };
    const checked = checkPlainDraft(input, mockFormData(input.companyId, ["in", "out"]));
    if (!checked.ok) return checked;
    if (checked.date.kind === "invalid") return { ok: false, code: "date" };
    const id = crypto.randomUUID();
    mockDrafts.set(id, { ...input, entryDate: checked.date.date, id, status: "draft" });
    return { ok: true, draftId: id };
  } catch (error) {
    console.error("saveDraft (mock) failed", error);
    return { ok: false, code: "failed" };
  }
}

export async function postDraftMock(draftId: string): Promise<PostResult> {
  try {
    if (!(await signedIn())) return { ok: false, code: "signedOut" };
    const draft = mockDrafts.get(draftId);
    if (!draft || draft.status !== "draft") return { ok: false, code: "invalid" };
    draft.status = "posted";
    return { ok: true };
  } catch (error) {
    console.error("postDraft (mock) failed", error);
    return { ok: false, code: "failed" };
  }
}
