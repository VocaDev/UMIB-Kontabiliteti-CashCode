// Where the documents module keeps its data: the tables and functions of #108 (supabase-store.ts).
// Every method runs as the signed-in user, so RLS only returns the companies the user belongs to.
// A company the user doesn't belong to looks empty, and writing to it gives "notFound",
// so nobody can learn which companies or documents exist.
import type { ActionResult } from "../ledger";
import { supabaseStore } from "./supabase-store";
import type { DocumentItem, DraftCard } from "./types";

/** Where the browser uploads the file: the bucket "documents", object "{companyId}/{documentId}". Members upload straight to it. */
export type UploadTarget = { bucket: "documents"; path: string };

/** Upload step 2. The type and the size come from the stored file, never from the browser. */
export type NewDocument = { companyId: string; id: string; fileName: string; fileSha256: string };

/** documentId: the new document, or the failed one that the same file tries again (#389). */
export type AddResult = { ok: true; documentId: string } | { ok: false; code: "notFound" | "duplicate" | "fileType" | "fileSize" | "tooMany" };

export interface DocumentsStore {
  listDocuments(companyId: string): Promise<DocumentItem[]>;
  /** The open AI drafts the owner must answer: everything except "safe", newest first, each with its draft_check. */
  listQuestions(companyId: string): Promise<DraftCard[]>;
  /** Upload step 1: a new document id and where to upload. No row is written yet. Null if the user isn't in the company. */
  prepareUpload(companyId: string): Promise<{ id: string; target: UploadTarget } | null>;
  /**
   * Upload step 2, after the file is in Storage: add_document checks the stored object, then
   * writes the document row and its read_document job in one call, so there are no rows without a file.
   */
  addDocument(doc: NewDocument): Promise<AddResult>;
  /** "Provo përsëri" on a document the AI couldn't read (#389). notFailed: it is being read again, or recorded, meanwhile. */
  retryDocument(documentId: string): Promise<{ ok: true } | { ok: false; code: "notFound" | "notFailed" }>;
  /** "Po": the ledger's post_draft. The draft is kept, and its document is recorded. */
  postDraft(draftId: string): Promise<ActionResult<{ entryId: string }>>;
  /** "Jo": the ledger's reject_draft, for every member. Nothing is posted; the draft is kept and its document rejected. */
  rejectDraft(draftId: string): Promise<ActionResult<null>>;
}

export const store: DocumentsStore = supabaseStore;
