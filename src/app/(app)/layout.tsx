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
  // Freelance (#226): the companies where the user is admin or accountant, and the open one among them.
  const firm = mode === "firm" ? await resolveCompany().catch(() => null) : null;
  const firmClients = firm?.status === "ready" ? firm.memberships.map(({ company }) => ({
    id: company.id, name: company.name, short: company.name, nui: company.nui ?? "", color: company.color ?? "var(--link)",
  })) : [];
  // The open client's own months for the period picker, so its books and the picker agree.
  const firmPeriod = firm?.status === "ready" ? await resolveBusinessPeriod().catch(() => null) : null;
  return (
    <AppShell initialMode={mode} initialClientId={firm?.status === "ready" ? firm.company.id : clientId}
      business={business} firmClients={firmClients}
      firmPeriods={firmPeriod?.status === "ready" ? { period: firmPeriod.period, periods: firmPeriod.periods } : null}>
      {unavailable
        ? <PageHeader title={unavailable.t("data.companyUnavailable")} lede={unavailable.t("data.noCompany")} />
        : children}
    </AppShell>
  );
}
