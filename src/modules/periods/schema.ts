// What the seal form may send. The database checks the role, the order of months and the checklist.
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
