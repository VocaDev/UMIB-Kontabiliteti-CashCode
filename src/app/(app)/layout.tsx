import type { ReactNode } from "react";
import { serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { AppShell } from "@/components/shell/app-shell";
import { readClientId, readMode } from "@/components/shell/server";
import { countWaitingDrafts } from "@/modules/documents";
import { resolveBusinessPeriod } from "@/modules/periods";
import { resolveCompany } from "@/modules/tenancy/queries";

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const [mode, clientId] = await Promise.all([readMode(), readClientId()]);
  const company = mode === "business" || mode === "owner" ? await resolveCompany().catch(() => null) : null;
  const [selected, waitingDrafts] = company?.status === "ready" ? await Promise.all([
    resolveBusinessPeriod().catch(() => null),
    // The badge is a hint: if the count can't be read, the menu shows none rather than failing the page.
    countWaitingDrafts(company).catch(() => 0),
  ]) : [null, 0];
  const business = company?.status === "ready" ? {
    company: company.company,
    role: company.role,
    companies: company.memberships.map(({ company }) => ({ id: company.id, name: company.name })),
    period: selected?.status === "ready" ? selected.period : null,
    periods: selected?.status === "ready" ? selected.periods : [],
    waitingDrafts,
  } : null;
  const unavailable = mode === "owner" && company?.status === "noCompany" ? await serverT() : null;
  return (
    <AppShell initialMode={mode} initialClientId={clientId} business={business}>
      {unavailable
        ? <PageHeader title={unavailable.t("data.companyUnavailable")} lede={unavailable.t("data.noCompany")} />
        : children}
    </AppShell>
  );
}
