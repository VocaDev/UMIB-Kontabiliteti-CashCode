import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { readClientId, readMode } from "@/components/shell/server";
import { resolveBusinessPeriod } from "@/modules/periods/queries";
import { resolveCompany } from "@/modules/tenancy/queries";

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const [mode, clientId] = await Promise.all([readMode(), readClientId()]);
  const company = mode === "business" ? await resolveCompany().catch(() => null) : null;
  const selected = company?.status === "ready" ? await resolveBusinessPeriod().catch(() => null) : null;
  const business = company?.status === "ready" ? {
    company: company.company,
    role: company.role,
    companies: company.memberships.map(({ company }) => ({ id: company.id, name: company.name })),
    period: selected?.status === "ready" ? selected.period : null,
    periods: selected?.status === "ready" ? selected.periods : [],
  } : null;
  return <AppShell initialMode={mode} initialClientId={clientId} business={business}>{children}</AppShell>;
}
