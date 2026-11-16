"use server";

// The documents actions (notes/architecture.md, section 5): get the user, check the input,
// do the work through the store, return { ok } or { ok: false, code }, refresh the page.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseDraftChange, parseTarget, parseUploadRequest } from "./schema";
import { store, type UploadTarget } from "./store";
import type { ActionResult } from "./types";

const PAGE = "/business-documents";

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/** Step 1 of an upload: the document row, and a signed URL for the file (null with the mock). */
export async function requestUpload(input: unknown): Promise<ActionResult<{ documentId: string; target: UploadTarget }>> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, code: "signedOut" };
  const parsed = parseUploadRequest(input);
  if (!parsed.ok) return parsed;
  const { id, target } = await store.addDocument({ ...parsed.data, uploadedBy: userId });
  return { ok: true, data: { documentId: id, target } };
}

/** Step 2: the file is in Storage. The AI starts reading it. */
export async function confirmUpload(input: unknown): Promise<ActionResult> {
  if (!(await currentUserId())) return { ok: false, code: "signedOut" };
  const parsed = parseTarget(input);
  if (!parsed.ok) return parsed;
  if (!(await store.markUploaded(parsed.data.companyId, parsed.data.id))) return { ok: false, code: "notFound" };
  revalidatePath(PAGE);
  return { ok: true, data: null };
}

/** "Ndrysho": the owner corrects the amount or the date of a draft. */
export async function changeDraft(input: unknown): Promise<ActionResult> {
  if (!(await currentUserId())) return { ok: false, code: "signedOut" };
  const parsed = parseDraftChange(input);
  if (!parsed.ok) return parsed;
  const { companyId, id, amount, entryDate } = parsed.data;
  if (!(await store.changeDraft(companyId, id, { amount, entryDate }))) return { ok: false, code: "notFound" };
  revalidatePath(PAGE);
  return { ok: true, data: null };
}

/** "Po": posts the draft through post_draft. */
export async function approveDraft(input: unknown): Promise<ActionResult> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, code: "signedOut" };
  const parsed = parseTarget(input);
  if (!parsed.ok) return parsed;
  const result = await store.postDraft(parsed.data.companyId, parsed.data.id, userId);
  if (!result.ok) return result;
  revalidatePath(PAGE);
  return { ok: true, data: null };
}
