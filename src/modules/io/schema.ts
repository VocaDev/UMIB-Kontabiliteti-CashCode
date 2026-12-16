// Input checks for the import actions. Only CSV for now: #138 refuses Excel and XML until
// openpyxl and defusedxml are approved, and says "save it as CSV".
import type { ImportKind, IoErrorCode } from "./types";

type Parsed<T> = { ok: true; data: T } | { ok: false; code: IoErrorCode };

// Company, bank account and batch ids are UUIDs, as in the database.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS: ImportKind[] = ["bank_statement", "chart_of_accounts", "opening_balances"];
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;

export type StartImport = { companyId: string; kind: ImportKind; bankAccountId: string | null; fileName: string; sizeBytes: number };

export function parseStartImport(input: unknown): Parsed<StartImport> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const kind = v.kind as ImportKind;
  const bankAccountId = v.bankAccountId == null || v.bankAccountId === "" ? null : String(v.bankAccountId);
  const fileName = String(v.fileName ?? "").trim().slice(0, 200);
  const sizeBytes = Number(v.sizeBytes);
  if (!ID.test(companyId) || !KINDS.includes(kind) || !fileName || !Number.isInteger(sizeBytes)) return { ok: false, code: "invalid" };
  // A statement belongs to one bank account; the chart of accounts and the opening balances to none.
  if ((kind === "bank_statement") !== (bankAccountId !== null)) return { ok: false, code: "invalid" };
  if (bankAccountId !== null && !ID.test(bankAccountId)) return { ok: false, code: "invalid" };
  if (!fileName.toLowerCase().endsWith(".csv")) return { ok: false, code: "fileType" };
  if (sizeBytes <= 0) return { ok: false, code: "fileEmpty" };
  if (sizeBytes > IMPORT_MAX_BYTES) return { ok: false, code: "fileSize" };
  return { ok: true, data: { companyId, kind, bankAccountId, fileName, sizeBytes } };
}

export type BatchTarget = { companyId: string; batchId: string };

export function parseBatchTarget(input: unknown): Parsed<BatchTarget> {
  const v = (input ?? {}) as Record<string, unknown>;
  const companyId = String(v.companyId ?? "");
  const batchId = String(v.batchId ?? "");
  if (!ID.test(companyId) || !ID.test(batchId)) return { ok: false, code: "invalid" };
  return { ok: true, data: { companyId, batchId } };
}
