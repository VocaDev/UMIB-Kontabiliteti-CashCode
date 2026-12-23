"use server";

// "Klient i ri" (#234, step 1): the freelance accountant adds a client company. create_company runs as the
// signed-in user and makes him its admin, with the chart from the template and two years of months. The new
// company becomes the open client, so the next steps work on it.
// Relative imports, so vitest can load this file (it has no "@/" alias).
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { BUSINESS_PERIOD_COOKIE, CLIENT_COOKIE } from "../../components/shell/preferences";
import { createClient } from "../../lib/supabase/server";
import { todayInKosovo } from "../invoices/payment";
import { parseCompany, startMonth, type CompanyField, type FieldErrors } from "./schema";

export type AddClientResult =
  | { ok: true; companyId: string }
  | { ok: false; code: "invalid"; fields: FieldErrors<CompanyField> }
  | { ok: false; code: "signedOut" | "failed" };

export async function addClient(form: FormData): Promise<AddClientResult> {
  const input = parseCompany(form);
  if (!input.ok) return { ok: false, code: "invalid", fields: input.fields };
  const start = startMonth(form, todayInKosovo());
  try {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return { ok: false, code: "signedOut" };
    const { data, error } = await db.rpc("create_company", {
      p_name: input.data.name,
      p_nui: input.data.nui,
      p_business_kind: input.data.businessKind,
      p_vat_registered: input.data.vatRegistered,
      p_year: Number(start.slice(0, 4)),
    });
    if (error || typeof data !== "string") {
      return { ok: false, code: error?.message?.includes("KX006") ? "signedOut" : "failed" };
    }
    const kept = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" } as const;
    (await cookies()).set(CLIENT_COOKIE, data, kept);
    (await cookies()).set(BUSINESS_PERIOD_COOKIE, start, kept);
    revalidatePath("/clients");
    return { ok: true, companyId: data };
  } catch {
    return { ok: false, code: "failed" };
  }
}
