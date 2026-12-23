import { BUSINESS_KINDS } from "./schema";

export type CompanyFields = { name: string; nui: string | null; vat_registered: boolean; business_kind: string | null;
  vat_number?: string | null; address?: string | null;
  /** For the taxes of the quarter (#392). */
  legal_form?: LegalForm; tax_regime?: TaxRegime };
export const LEGAL_FORMS = ["company", "individual"] as const;
export const TAX_REGIMES = ["real", "small"] as const;
type LegalForm = (typeof LEGAL_FORMS)[number];
type TaxRegime = (typeof TAX_REGIMES)[number];
export const ADDRESS_LIMIT = 300;
export function settingsChanges(form: FormData, current: CompanyFields, hasEntries: boolean) {
  const name = String(form.get("name") ?? "").trim();
  const nui = form.has("nui") ? String(form.get("nui")).replace(/\s/g,"") || null : current.nui;
  const rawVat = form.get("vat");
  const vat = rawVat === null ? current.vat_registered : rawVat === "yes";
  const kind = form.has("kind") ? String(form.get("kind")) : current.business_kind;
  // Both are printed on invoices, so they can be filled in at any time, also after the first entry.
  const address = form.has("address") ? String(form.get("address")).trim().replace(/\s+/g, " ") || null : undefined;
  const vatNumber = vat && form.has("vatNumber") ? String(form.get("vatNumber")).replace(/\s/g, "") || null : undefined;
  if (address && address.length > ADDRESS_LIMIT || vatNumber && vatNumber !== current.vat_number && !/^\d{9}$/.test(vatNumber)) {
    return { ok: false, code: "invalid" } as const;
  }
  const legalForm = LEGAL_FORMS.find((value) => value === form.get("legalForm"));
  const regime = TAX_REGIMES.find((value) => value === form.get("taxRegime"));
  if ((form.has("legalForm") && !legalForm) || (form.has("taxRegime") && !regime)) return { ok: false, code: "invalid" } as const;
  if (!name || name.length > 200 || (form.has("vat") && rawVat !== "yes" && rawVat !== "no") ||
      (nui !== current.nui && (nui === null || !/^\d{9}$/.test(nui))) ||
      (kind !== current.business_kind && !BUSINESS_KINDS.some((k)=>k===kind))) return { ok: false, code: "invalid" } as const;
  if (hasEntries && (nui !== current.nui || vat !== current.vat_registered)) return { ok: false, code: "locked" } as const;
  return { ok: true, data: { name, business_kind: kind, ...(address === undefined ? {} : { address }), ...(legalForm ? { legal_form: legalForm } : {}), ...(regime ? { tax_regime: regime } : {}), ...(vatNumber === undefined ? {} : { vat_number: vatNumber }), ...(!hasEntries ? { nui, vat_registered: vat, ...(!vat?{vat_number:null}:{}) } : {}) } } as const;
}
