"use server";

// "+ Furnitor i ri" on the plain form (#157, B15): adds a supplier with a name and an optional NUI, and
// returns it, so the form can pick it at once and an unpaid bill can be saved for it.
// It uses the partners module's own checks (parsePartner), and writes as the signed-in user through RLS,
// which lets only admins and accountants add partners. Meant to be swapped for the partners module's
// add action when that lands; the form only needs { id, name } back.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { revalidatePath } from "next/cache";
import { createClient } from "../../lib/supabase/server";
import { parsePartner } from "../partners/schema";

export type NewSupplierCode = "name" | "nui" | "duplicateNui" | "signedOut" | "unauthorized" | "failed";
export type NewSupplierResult = { ok: true; partner: { id: string; name: string } } | { ok: false; code: NewSupplierCode };

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

type PartnerInput = { companyId: unknown; name: unknown; nui: unknown };

export async function addSupplier(input: PartnerInput): Promise<NewSupplierResult> {
  return addPartner(input, "supplier");
}

/** "+ Klient i ri" on "Lësho faturë" (B11): the same, for a customer. */
export async function addCustomer(input: PartnerInput): Promise<NewSupplierResult> {
  return addPartner(input, "customer");
}

async function addPartner(input: PartnerInput, kind: "supplier" | "customer"): Promise<NewSupplierResult> {
  if (typeof input?.companyId !== "string" || !UUID.test(input.companyId)) return { ok: false, code: "unauthorized" };
  const form = new FormData();
  form.set("name", typeof input.name === "string" ? input.name : "");
  if (typeof input.nui === "string" && input.nui.trim()) form.set("nui", input.nui);
  form.set("kind", kind);
  const parsed = parsePartner(form);
  if (!parsed.ok) return { ok: false, code: parsed.code === "nui" ? "nui" : "name" };

  try {
    const supabase = await createClient();
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return { ok: false, code: "signedOut" };
    const { data, error } = await supabase.from("partners")
      .insert({ ...parsed.data, company_id: input.companyId }).select("id, name").single();
    // 23505: the company already has a partner with this NUI. 42501: RLS (the owner role, or another company).
    if (error?.code === "23505") return { ok: false, code: "duplicateNui" };
    if (error?.code === "42501") return { ok: false, code: "unauthorized" };
    if (error || !data) return { ok: false, code: "failed" };
    for (const path of ["/partners", "/expenses", "/expenses/new", "/sales", "/sales/issue"]) revalidatePath(path);
    return { ok: true, partner: { id: data.id as string, name: data.name as string } };
  } catch (error) {
    // Only the error's name reaches the log, never the name or NUI.
    console.error("add supplier failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, code: "failed" };
  }
}
