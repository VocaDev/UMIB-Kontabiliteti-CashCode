// Where the documents module keeps its data. Until #108 (tables, Storage bucket, post_draft)
// and #107 (the AI worker) are merged, it is an in-memory mock with the same shapes.
// Switching to the database is one change: the `store` line at the bottom.
import { mockStore } from "./mock-store";
import type { DocumentItem, DraftCard, PostingContext } from "./types";

export type NewDocument = { companyId: string; fileName: string; mimeType: string; sizeBytes: number; uploadedBy: string };

/** A signed upload URL for documents/{companyId}/{documentId}, or null when there is no Storage (the mock). */
export type UploadTarget = { path: string; token: string } | null;

export type PostResult = { ok: true } | { ok: false; code: "notFound" | "posted" | "sealed" | "failed" };

export interface DocumentsStore {
  listDocuments(companyId: string): Promise<DocumentItem[]>;
  /** The drafts that wait for the owner: status draft, newest first. */
  listOpenDrafts(companyId: string): Promise<DraftCard[]>;
  postingContext(companyId: string): Promise<PostingContext>;
  /** Adds the document row (not shown yet) and returns where the file goes. */
  addDocument(doc: NewDocument): Promise<{ id: string; target: UploadTarget }>;
  /** The file is in Storage: show the document as "reading" and queue the read_document job. */
  markUploaded(companyId: string, documentId: string): Promise<boolean>;
  changeDraft(companyId: string, draftId: string, change: { amount: string; entryDate: string }): Promise<boolean>;
  /** Calls post_draft. The draft is kept, and its document is recorded. */
  postDraft(companyId: string, draftId: string, userId: string): Promise<PostResult>;
}

export const store: DocumentsStore = mockStore;
