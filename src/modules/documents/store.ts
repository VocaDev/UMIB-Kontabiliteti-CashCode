// Where the documents module keeps its data: the database (supabase-store.ts, the tables and
// functions of #108) or an in-memory mock with the same shapes (mock-store.ts).
// Switching is one change: the `store` line at the bottom.
// TODO(#109): point it at supabaseStore once the page knows the signed-in user's company
// (resolveCompany, PR #151). The mock's demo company "COMP_02" isn't a database id.
//
// Every method runs as one signed-in user (`userId`). The database store uses that user's
// session, so RLS only returns the companies the user belongs to; the mock checks a members
// list. A company the user doesn't belong to looks empty, and writing to it gives "notFound",
// so nobody can learn which companies or documents exist.
import type { ActionResult } from "../ledger";
import { mockStore } from "./mock-store";
import type { DocumentItem, DraftCard } from "./types";

/**
 * Where the browser uploads the file: the bucket "documents", object "{companyId}/{documentId}".
 * Members upload straight to it (the bucket's policy). Null in the mock, which has no Storage.
 */
export type UploadTarget = { bucket: "documents"; path: string } | null;

/** Upload step 2. The type and the size come from the stored file, never from the browser. */
export type NewDocument = { companyId: string; id: string; fileName: string; fileSha256: string };

export type AddResult = { ok: true } | { ok: false; code: "notFound" | "duplicate" | "fileType" | "fileSize" };

export interface DocumentsStore {
  listDocuments(userId: string, companyId: string): Promise<DocumentItem[]>;
  /** The open AI drafts the owner must answer: everything except "safe", newest first. */
  listQuestions(userId: string, companyId: string): Promise<DraftCard[]>;
  /** The user's role in the company: post_draft is for "admin" and "accountant". Null if not a member. */
  role(userId: string, companyId: string): Promise<string | null>;
  /** Upload step 1: a new document id and where to upload. No row is written yet. Null if the user isn't in the company. */
  prepareUpload(userId: string, companyId: string): Promise<{ id: string; target: UploadTarget } | null>;
  /**
   * Upload step 2, after the file is in Storage: add_document checks the stored object, then
   * writes the document row and its read_document job in one call, so there are no rows without a file.
   */
  addDocument(userId: string, doc: NewDocument): Promise<AddResult>;
  /** "Po": the ledger's post_draft. The draft is kept, and its document is recorded. */
  postDraft(userId: string, companyId: string, draftId: string): Promise<ActionResult<{ entryId: string }>>;
}

export const store: DocumentsStore = mockStore;
