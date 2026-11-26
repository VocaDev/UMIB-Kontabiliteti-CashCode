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
