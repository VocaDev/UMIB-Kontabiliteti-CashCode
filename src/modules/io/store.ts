// What the io module needs from the database (supabase-store.ts): the tables, the private
// "imports" bucket and confirm_import of #122. Every call runs as the signed-in user, so RLS only
// shows the companies they belong to, and only an admin or accountant can start, cancel or
// confirm. Nothing here posts: confirm_import only moves rows into bank_lines or accounts.
import type { StartImport } from "./schema";
import { supabaseStore } from "./supabase-store";
import type { BatchView } from "./types";

export type ConfirmResult = { ok: true; added: number } | { ok: false; code: "notFound" | "alreadyImported" | "notReady" };

export interface ImportStore {
  /** Writes the batch (status "uploading") and returns the file's path in the bucket. Null if the database refuses. */
  prepareImport(input: StartImport): Promise<{ batchId: string; path: string } | null>;
  /** The file is in Storage: queue the import job. False if this user can't. */
  queueImport(batchId: string): Promise<boolean>;
  /** The company's batch with its rows, errors and summary, as the job left them. */
  getBatch(companyId: string, batchId: string): Promise<BatchView | null>;
  /** confirm_import: all the rows move into their table in one transaction, or none. */
  confirm(batchId: string): Promise<ConfirmResult>;
  cancel(companyId: string, batchId: string): Promise<boolean>;
}

export const store: ImportStore = supabaseStore;
