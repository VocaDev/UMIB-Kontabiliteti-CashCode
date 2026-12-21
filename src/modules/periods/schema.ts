// What the seal and the reopen forms may send. The database checks the role, the order of months and the rest.
export const SEAL_REASON_MAX = 500;

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function parseSeal(input: unknown):
  { ok: true; data: { periodId: string; reason: string } } | { ok: false; code: "invalid" | "KX016" } {
  if (typeof input !== "object" || input === null) return { ok: false, code: "invalid" };
  const { periodId, reason } = input as Record<string, unknown>;
  if (typeof periodId !== "string" || !UUID.test(periodId)) return { ok: false, code: "invalid" };
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (!trimmed) return { ok: false, code: "KX016" };
  if (trimmed.length > SEAL_REASON_MAX || trimmed.includes("\0")) return { ok: false, code: "invalid" };
  return { ok: true, data: { periodId, reason: trimmed } };
}

export const isRequestId = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

// What "Dërgo raportin" may send (#298): the month and an optional note for the CEO. The database checks
// the role, that the month is sealed and that it wasn't sent before.
export const REPORT_NOTE_MAX = 2000;

export function parseMonthReport(periodId: unknown, note: unknown):
  { ok: true; data: { periodId: string; note: string | null } } | { ok: false; code: "invalid" | "KX007" } {
  if (typeof periodId !== "string" || !UUID.test(periodId)) return { ok: false, code: "invalid" };
  if (note !== undefined && note !== null && typeof note !== "string") return { ok: false, code: "invalid" };
  const trimmed = (note ?? "").trim();
  if (trimmed.includes("\0")) return { ok: false, code: "invalid" };
  if (trimmed.length > REPORT_NOTE_MAX) return { ok: false, code: "KX007" };
  return { ok: true, data: { periodId, note: trimmed || null } };
}

// What "Mbylle vitin" may send (#238): the company of the page and the year.
export function parseCloseYear(input: unknown): { companyId: string; year: number } | null {
  if (typeof input !== "object" || input === null) return null;
  const { companyId, year } = input as Record<string, unknown>;
  if (!isRequestId(companyId) || typeof year !== "number" || !Number.isInteger(year) || year < 2000 || year > 2100) return null;
  return { companyId, year };
}
