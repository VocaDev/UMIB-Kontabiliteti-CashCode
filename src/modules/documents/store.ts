// Where the documents module keeps its data. Until #108 (tables, Storage bucket, post_draft)
// and #107 (the AI worker) are merged, it is an in-memory mock with the same shapes.
// Switching to the database is one change: the `store` line at the bottom.
//
// Every method runs as one signed-in user (`userId`). The database store uses that user's
// session, so RLS only returns the companies the user belongs to; the mock checks a members
// list. A company the user doesn't belong to looks empty, and writing to it gives "notFound",
// so nobody can learn which companies or documents exist.
import { mockStore } from "./mock-store";
import type { DocumentItem, DraftCard, PostingContext } from "./types";

/** Where the browser uploads the file: a signed URL for documents/{companyId}/{documentId}. Null in the mock, which has no Storage. */
export type UploadTarget = { path: string; token: string } | null;

export type NewDocument = { companyId: string; id: string; fileName: string; mimeType: string; sizeBytes: number };

export type AddResult = { ok: true } | { ok: false; code: "notFound" | "duplicate" };

export type PostResult = { ok: true } | { ok: false; code: "notFound" | "posted" | "sealed" };

export interface DocumentsStore {
  listDocuments(userId: string, companyId: string): Promise<DocumentItem[]>;
  /** The open drafts the owner must answer: everything except "safe", newest first. */
  listQuestions(userId: string, companyId: string): Promise<DraftCard[]>;
  postingContext(userId: string, companyId: string): Promise<PostingContext>;
  /** Upload step 1: a new document id and where to upload. No row is written yet. Null if the user isn't in the company. */
  prepareUpload(userId: string, companyId: string): Promise<{ id: string; target: UploadTarget } | null>;
  /**
   * Upload step 2, after the file is in Storage: checks the stored object, then writes the
   * document row and its read_document job in one call, so there are no rows without a file.
   */
  addDocument(userId: string, doc: NewDocument): Promise<AddResult>;
  /** "Ndrysho". The database function (proposed: change_draft in #108) rebalances the lines and logs the change. */
  changeDraft(userId: string, companyId: string, draftId: string, change: { amount: string; entryDate: string }): Promise<boolean>;
  /** "Po": post_draft. The draft is kept, and its document is recorded. */
  postDraft(userId: string, companyId: string, draftId: string): Promise<PostResult>;
}

export const store: DocumentsStore = mockStore;
