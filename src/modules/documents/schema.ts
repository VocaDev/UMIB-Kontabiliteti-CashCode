// Input checks for the documents actions. Only the shape: the store and the database
// check the rest (rights, the period, the 10-page limit).
import { checkUploadFile, resolveUploadType } from "../../components/ui/uploadCheck";
import type { NewDocument } from "./store";
import type { DocumentsErrorCode } from "./types";

type Parsed<T> = { ok: true; data: T } | { ok: false; code: DocumentsErrorCode };

// TODO(#109): the UUID check of src/modules/ledger/schema.ts once the store is the database
// (the mock's ids, like "COMP_02", aren't UUIDs). For "Po", the ledger's postDraft checks it already.
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_NAME = 200;

export type UploadRequest = { companyId: string; fileName: string; mimeType: string; sizeBytes: number };

export function parseUploadRequest(input: unknown): Parsed<UploadRequest> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const fileName = String(v.fileName ?? "").trim().slice(0, MAX_NAME);
  const mimeType = resolveUploadType({ name: String(v.fileName ?? ""), type: String(v.mimeType ?? "") });
  const sizeBytes = Number(v.sizeBytes);
  if (!ID.test(companyId) || !fileName || !Number.isInteger(sizeBytes) || sizeBytes < 0) {
    return { ok: false, code: "invalid" };
  }
  // The same checks as the browser, because a request can skip the browser.
  const problem = checkUploadFile({ name: fileName, type: mimeType, size: sizeBytes });
  if (problem === "type") return { ok: false, code: "fileType" };
  if (problem === "size") return { ok: false, code: "fileSize" };
  if (problem === "empty") return { ok: false, code: "fileEmpty" };
  return { ok: true, data: { companyId, fileName, mimeType, sizeBytes } };
}

const SHA256 = /^[0-9a-f]{64}$/;

/**
 * Upload step 2: the id from step 1, the file name and the file's SHA-256 (hashed in the
 * browser). add_document reads the type and the size from the stored file.
 */
export function parseNewDocument(input: unknown): Parsed<NewDocument> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const id = String(v.id ?? "");
  const fileName = String(v.fileName ?? "").trim().slice(0, MAX_NAME);
  const fileSha256 = String(v.fileSha256 ?? "").toLowerCase();
  if (!ID.test(companyId) || !ID.test(id) || !fileName || !SHA256.test(fileSha256)) return { ok: false, code: "invalid" };
  return { ok: true, data: { companyId, id, fileName, fileSha256 } };
}

export type Target = { companyId: string; id: string };

export function parseTarget(input: unknown): Parsed<Target> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const id = String(v.id ?? "");
  if (!ID.test(companyId) || !ID.test(id)) return { ok: false, code: "invalid" };
  return { ok: true, data: { companyId, id } };
}
