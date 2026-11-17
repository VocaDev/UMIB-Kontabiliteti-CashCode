// Input checks for the documents actions. Only the shape: the store and the database
// check the rest (rights, the period, the 10-page limit).
import { checkUploadFile, resolveUploadType } from "../../components/ui/uploadCheck";
import { parseDateInput } from "../../components/ui/postingDate";
import { toCents } from "../../lib/money";
import type { DocumentsErrorCode } from "./types";

type Parsed<T> = { ok: true; data: T } | { ok: false; code: DocumentsErrorCode };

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

export type NewDocumentInput = UploadRequest & { id: string };

/** Upload step 2: the same file details again (checked again), plus the id from step 1. */
export function parseNewDocument(input: unknown): Parsed<NewDocumentInput> {
  const file = parseUploadRequest(input);
  if (!file.ok) return file;
  const id = String((input as Record<string, unknown>).id ?? "");
  if (!ID.test(id)) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...file.data, id } };
}

export type Target = { companyId: string; id: string };

export function parseTarget(input: unknown): Parsed<Target> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const id = String(v.id ?? "");
  if (!ID.test(companyId) || !ID.test(id)) return { ok: false, code: "invalid" };
  return { ok: true, data: { companyId, id } };
}

export type DraftChange = Target & { amount: string; entryDate: string };

/** The largest amount NUMERIC(18,2) holds: 9 999 999 999 999 999,99. */
const MAX_CENTS = BigInt("999999999999999999");

/** "Ndrysho": a new amount (a decimal string from the money field) and a new date. */
export function parseDraftChange(input: unknown): Parsed<DraftChange> {
  const target = parseTarget(input);
  if (!target.ok) return target;
  const v = input as Record<string, unknown>;
  const entryDate = parseDateInput(String(v.entryDate ?? ""));
  let cents: bigint;
  try {
    cents = toCents(String(v.amount ?? ""));
  } catch {
    return { ok: false, code: "invalid" };
  }
  if (!entryDate || cents <= BigInt(0) || cents > MAX_CENTS) return { ok: false, code: "invalid" };
  return { ok: true, data: { ...target.data, amount: String(v.amount).trim(), entryDate } };
}
