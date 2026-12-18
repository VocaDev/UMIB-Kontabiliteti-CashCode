"use server";

import { revalidatePath } from "next/cache";
import { resolveCompany } from "../tenancy/queries";
import { getPartner } from "./queries";
import { isPartnerId, parsePartner, type PartnerInputError } from "./schema";

export type SavePartnerResult = { ok: true } | {
  ok: false;
  code: PartnerInputError | "signedOut" | "unauthorized" | "duplicateNui" | "notFound" | "failed";
};

export async function savePartner(companyId: string, partnerId: string | null, form: FormData): Promise<SavePartnerResult> {
  try {
    const context = await resolveCompany();
    if (context.status === "signedOut") return { ok: false, code: "signedOut" };
    if (context.status !== "ready" || context.company.id !== companyId || context.role === "owner") {
      return { ok: false, code: "unauthorized" };
    }
    if (partnerId !== null && (typeof partnerId !== "string" || !isPartnerId(partnerId))) {
      return { ok: false, code: "notFound" };
    }

    let parsed = parsePartner(form);
    if (!parsed.ok && parsed.code === "nui" && partnerId !== null) {
      const current = await getPartner(context, partnerId);
      if (!current) return { ok: false, code: "notFound" };
      parsed = parsePartner(form, current.nui);
    }
    if (!parsed.ok) return parsed;

    const table = context.db.from("partners");
    const write = partnerId === null
      ? table.insert({ ...parsed.data, company_id: context.company.id })
      : table.update(parsed.data).eq("company_id", context.company.id).eq("id", partnerId);
    const { data, error } = await write.select("id").maybeSingle();
    if (error?.code === "23505") return { ok: false, code: "duplicateNui" };
    if (error?.code === "42501") return { ok: false, code: "unauthorized" };
    if (error) return { ok: false, code: "failed" };
    if (!data) return { ok: false, code: partnerId === null ? "failed" : "notFound" };

    revalidatePath("/partners");
    revalidatePath("/sales");
    revalidatePath("/sales/new");
    if (partnerId) revalidatePath(`/sales/${partnerId}`);
    revalidatePath("/expenses");
    return { ok: true };
  } catch {
    return { ok: false, code: "failed" };
  }
}

export type SaveNuiResult = { ok: true } | {
  ok: false; code: "nui" | "signedOut" | "unauthorized" | "duplicateNui" | "notFound" | "failed";
};

// "Shto NUI" on the VAT return (#236). The return names the entry, so the supplier is the partner of that
// entry's first line that has one, as in vat_book_documents. Only an empty NUI is filled in: changing one
// is done in Partnerët. RLS and the company filter keep it inside the open company.
export async function saveSupplierNui(entryId: unknown, nui: unknown): Promise<SaveNuiResult> {
  const digits = typeof nui === "string" ? nui.replace(/\s+/g, "") : "";
  if (!/^\d{9}$/.test(digits)) return { ok: false, code: "nui" };
  if (typeof entryId !== "string" || !isPartnerId(entryId)) return { ok: false, code: "notFound" };
  try {
    const context = await resolveCompany();
    if (context.status === "signedOut") return { ok: false, code: "signedOut" };
    if (context.status !== "ready" || context.role === "owner") return { ok: false, code: "unauthorized" };
    const { db, company } = context;

    const line = await db.from("journal_lines").select("partner_id").eq("company_id", company.id).eq("entry_id", entryId)
      .not("partner_id", "is", null).order("line_no").limit(1).maybeSingle();
    if (line.error) return { ok: false, code: "failed" };
    if (!line.data) return { ok: false, code: "notFound" };

    const { data, error } = await db.from("partners").update({ nui: digits }).eq("company_id", company.id)
      .eq("id", line.data.partner_id).or("nui.is.null,nui.eq.").select("id").maybeSingle();
    if (error?.code === "23505") return { ok: false, code: "duplicateNui" };
    if (error?.code === "42501") return { ok: false, code: "unauthorized" };
    if (error) return { ok: false, code: "failed" };
    if (!data) return { ok: false, code: "notFound" };

    ["/vat", "/periods", "/month", "/partners", "/sales", "/expenses"].forEach((path) => revalidatePath(path));
    return { ok: true };
  } catch {
    return { ok: false, code: "failed" };
  }
}
