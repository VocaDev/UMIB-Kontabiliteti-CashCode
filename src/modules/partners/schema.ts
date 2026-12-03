export const PARTNER_NAME_LIMIT = 500;
export const PARTNER_KINDS = ["customer", "supplier", "both"] as const;

export type PartnerKind = (typeof PARTNER_KINDS)[number];
export type PartnerFields = { name: string; nui: string | null; kind: PartnerKind };
export type PartnerInputError = "name" | "nameTooLong" | "nui" | "kind";

export function partnerKindKey(kind: PartnerKind) {
  return kind === "both" ? "data.partnerBoth" : `business.partner.${kind}` as const;
}

export function isPartnerId(value: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
}

export function parsePartner(form: FormData, existingNui?: string | null):
  { ok: true; data: PartnerFields } | { ok: false; code: PartnerInputError } {
  const name = form.get("name");
  if (typeof name !== "string" || !name.trim() || name.includes("\0")) return { ok: false, code: "name" };

  if (name.trim().length > PARTNER_NAME_LIMIT) return { ok: false, code: "nameTooLong" };

  const rawNui = form.get("nui");
  if (rawNui !== null && typeof rawNui !== "string") return { ok: false, code: "nui" };
  const nui = rawNui?.replace(/\s+/g, "") || null;
  // Keep an existing legacy value when only the other fields are edited.
  const preserveNui = rawNui !== null && rawNui === existingNui;
  if (!preserveNui && nui !== null && !/^\d{9}$/.test(nui)) return { ok: false, code: "nui" };

  const kind = PARTNER_KINDS.find((value) => value === form.get("kind"));
  if (!kind) return { ok: false, code: "kind" };
  return { ok: true, data: { name: name.trim(), nui: preserveNui ? existingNui : nui, kind } };
}
