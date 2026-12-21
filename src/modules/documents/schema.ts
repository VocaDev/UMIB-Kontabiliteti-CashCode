// Input checks for the documents actions. Only the shape: the store and the database
// check the rest (rights, the period, the 10-page limit).
import { checkUploadFile, resolveUploadType } from "../../components/ui/uploadCheck";
import type { NewDocument } from "./store";
import type { DocumentsErrorCode } from "./types";

type Parsed<T> = { ok: true; data: T } | { ok: false; code: DocumentsErrorCode };

// Company, document and draft ids are UUIDs, as in the database.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME = 200;

/** The longest question to the owner that request_document accepts as a note ("Pyet pronarin", #181). */
export const MAX_QUESTION = 500;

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

export function parseRequestUpload(input: unknown): Parsed<{ requestId: string; documentId: string }> {
  const { requestId, documentId } = (input ?? {}) as Record<string, unknown>;
  if (typeof requestId !== "string" || typeof documentId !== "string" || !ID.test(requestId) || !ID.test(documentId)) {
    return { ok: false, code: "invalid" };
  }
  return { ok: true, data: { requestId, documentId } };
}

export function parseTarget(input: unknown): Parsed<Target> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const id = String(v.id ?? "");
  if (!ID.test(companyId) || !ID.test(id)) return { ok: false, code: "invalid" };
  return { ok: true, data: { companyId, id } };
}

/** "Pyet pronarin": the draft and a question of 1 to MAX_QUESTION characters, trimmed. */
export function parseQuestion(input: unknown): Parsed<{ draftId: string; note: string }> {
  const v = (input ?? {}) as Record<string, unknown>;
  const draftId = String(v.draftId ?? "");
  const note = typeof v.note === "string" ? v.note.trim() : "";
  if (!ID.test(draftId) || !note || note.length > MAX_QUESTION) return { ok: false, code: "invalid" };
  return { ok: true, data: { draftId, note } };
}

/** The owner's answer: to a request, or to the question of a draft. As long as a question may be. */
export function parseAnswer(input: unknown): { ok: true; data: { kind: "request" | "draft"; id: string; text: string } } | { ok: false; code: "invalid" } {
  const v = (input ?? {}) as Record<string, unknown>;
  const id = String(v.id ?? "");
  const text = typeof v.text === "string" ? v.text.trim() : "";
  if ((v.kind !== "request" && v.kind !== "draft") || !ID.test(id) || !text || text.length > MAX_QUESTION) return { ok: false, code: "invalid" };
  return { ok: true, data: { kind: v.kind, id, text } };
}

/** The document id in /expenses/new?document=…, or null. */
export const documentParam = (value: unknown) => (typeof value === "string" && ID.test(value) ? value : null);
