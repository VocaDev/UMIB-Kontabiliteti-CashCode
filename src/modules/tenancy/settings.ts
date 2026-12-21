import { BUSINESS_KINDS } from "./schema";

export type CompanyFields = { name: string; nui: string | null; vat_registered: boolean; business_kind: string | null };
export function settingsChanges(form: FormData, current: CompanyFields, hasEntries: boolean) {
  const name = String(form.get("name") ?? "").trim();
  const nui = form.has("nui") ? String(form.get("nui")).replace(/\s/g,"") || null : current.nui;
  const rawVat = form.get("vat");
  const vat = rawVat === null ? current.vat_registered : rawVat === "yes";
  const kind = form.has("kind") ? String(form.get("kind")) : current.business_kind;
  if (!name || name.length > 200 || (form.has("vat") && rawVat !== "yes" && rawVat !== "no") ||
      (nui !== current.nui && (nui === null || !/^\d{9}$/.test(nui))) ||
      (kind !== current.business_kind && !BUSINESS_KINDS.some((k)=>k===kind))) return { ok: false, code: "invalid" } as const;
  if (hasEntries && (nui !== current.nui || vat !== current.vat_registered)) return { ok: false, code: "locked" } as const;
  return { ok: true, data: { name, business_kind: kind, ...(!hasEntries ? { nui, vat_registered: vat, ...(!vat?{vat_number:null}:{}) } : {}) } } as const;
}
