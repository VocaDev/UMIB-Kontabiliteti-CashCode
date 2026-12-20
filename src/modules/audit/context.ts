import { cookies } from "next/headers";
import { CLIENT_COOKIE } from "../../components/shell/preferences";
import { readMode } from "../../components/shell/server";
import { resolveCompany } from "../tenancy/queries";

export async function resolveAuditCompany(requested: string | null) {
  const [mode, owned] = await Promise.all([readMode(), resolveCompany()]);
  if (owned.status !== "ready") return { status: owned.status } as const;
  if (mode !== "firm" && mode !== "business") return { status: "forbidden" } as const;

  const choices = mode === "firm" ? owned.memberships.filter(({ role }) => role !== "owner") : [];
  const preferred = (await cookies()).get(CLIENT_COOKIE)?.value;
  const picked = mode === "business" ? (requested && requested !== owned.company.id ? null : owned)
    : choices.find(({ company }) => company.id === (requested ?? preferred ?? owned.company.id));
  if (requested && !picked) return { status: "forbidden" } as const;
  const context = picked ? { db: owned.db, company: picked.company, role: picked.role } : null;
  return { status: "ready", mode, context, choices } as const;
}
