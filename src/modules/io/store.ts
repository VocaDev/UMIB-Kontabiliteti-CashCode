// Where the io module keeps its imports. Until #122 (import tables, the imports bucket,
// confirm_import) and the jobs of #123 are merged, it is an in-memory mock with the same shapes.
// Switching to the database is one change: the `store` line at the bottom.
//
// Every method runs as one signed-in user. The database store uses that user's session, so
// RLS only shows the companies they belong to; the mock checks a members list. Nothing here
// posts: confirm_import only moves rows into bank_lines or accounts, as #122 says.
import { mockImportStore } from "./mock-store";
import type { StartImport } from "./schema";
import type { BankAccountOption, BatchView } from "./types";

/** A signed upload URL in the imports bucket, or "mock" when the mock keeps the file itself. */
export type ImportTarget = { kind: "storage"; path: string; token: string } | { kind: "mock" };

export type ConfirmResult = { ok: true } | { ok: false; code: "notFound" | "hasErrors" | "done" };

export interface ImportStore {
  bankAccounts(userId: string, companyId: string): Promise<BankAccountOption[]>;
  /** Writes the batch (status "uploading") and returns where the file goes. Null if the user isn't in the company. */
  prepareImport(userId: string, input: StartImport): Promise<{ batchId: string; target: ImportTarget } | null>;
  /** The file is in Storage: queue the import job. */
  fileUploaded(userId: string, companyId: string, batchId: string): Promise<boolean>;
  /** The batch with its rows, errors and summary, as the job left them. */
  getBatch(userId: string, companyId: string, batchId: string): Promise<BatchView | null>;
  /** confirm_import: moves the rows into their table in one transaction; refused while there are errors. */
  confirm(userId: string, companyId: string, batchId: string): Promise<ConfirmResult>;
  cancel(userId: string, companyId: string, batchId: string): Promise<boolean>;
}

export const store: ImportStore = mockImportStore;
