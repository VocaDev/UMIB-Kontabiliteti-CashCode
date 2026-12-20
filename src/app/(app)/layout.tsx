import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import type { ShellUser } from "@/components/shell/sidebar";
import { workloadBadges } from "@/components/shell/real-badges";
import { AppShell } from "@/components/shell/app-shell";
import { readClientId, readMode } from "@/components/shell/server";
import { getPlatformCounts, isPlatformAdmin } from "@/modules/admin";
import { resolveBusinessPeriod } from "@/modules/periods";
import { OWN_HOME_PATH } from "@/modules/tenancy/home";
import { getBusinessSession, getFirmWorkload, resolveCompany } from "@/modules/tenancy/queries";

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const [mode, clientId] = await Promise.all([readMode(), readClientId()]);
  // The mode is a cookie anyone can write, so the Admin menu asks the database (#243). Not the platform
  // admin: his own home, which also puts his own mode back.
  const platformAdmin = await isPlatformAdmin().catch(() => false);
  if (mode === "admin" && !platformAdmin) redirect(OWN_HOME_PATH);
  const platformCounts = mode === "admin" ? await getPlatformCounts().catch(() => null) : null;
  const company = mode === "business" || mode === "owner" ? await resolveCompany().catch(() => null) : null;
  const selected = company?.status === "ready" ? await resolveBusinessPeriod().catch(() => null) : null;
  const business = company?.status === "ready" ? {
    company: company.company,
    role: company.role,
    companies: company.memberships.map(({ company }) => ({ id: company.id, name: company.name })),
    period: selected?.status === "ready" ? selected.period : null,
    periods: selected?.status === "ready" ? selected.periods : [],
  } : null;
  const unavailable = mode === "owner" && company?.status === "noCompany" ? await serverT() : null;
  // Freelance (#226): the companies where the user is admin or accountant, and the open one among them.
  const firm = mode === "firm" ? await resolveCompany().catch(() => null) : null;
  const firmClients = firm?.status === "ready" ? firm.memberships.map(({ company }) => ({
    id: company.id, name: company.name, short: company.name, nui: company.nui ?? "", color: company.color ?? "var(--link)",
  })) : [];
  // The open client's own months for the period picker, so its books and the picker agree.
  const firmPeriod = firm?.status === "ready" ? await resolveBusinessPeriod().catch(() => null) : null;
  const session = await getBusinessSession().catch(() => null);
  const profile = session ? await session.db.from("profiles").select("full_name").eq("id",session.user.id).maybeSingle<{ full_name: string }>() : null;
  const name: string = profile?.data?.full_name?.trim() || session?.user.email || "";
  const membershipRole = firm?.status === "ready" ? firm.role : company?.status === "ready" ? company.role : null;
  const role: ShellUser["role"] = mode === "admin" ? "user.platformAdmin" : membershipRole ? `people.role.${membershipRole}` : mode === "firm" ? "user.freelance" : "user.businessOwner";
  const user: ShellUser | null = name ? { name, initials: name.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase(), role } : null;
  const workload = firm?.status === "ready" ? await getFirmWorkload(firm).catch(() => null) : null;
  const badges = workload && firm?.status === "ready" ? workloadBadges(workload, firm.company.id) : {};
  return (
    <AppShell badges={badges} user={user} initialMode={mode} initialClientId={firm?.status === "ready" ? firm.company.id : clientId}
      business={business} firmClients={firmClients} platformAdmin={platformAdmin} platformCounts={platformCounts}
      firmPeriods={firmPeriod?.status === "ready" ? { period: firmPeriod.period, periods: firmPeriod.periods } : null}>
      {unavailable
        ? <PageHeader title={unavailable.t("data.companyUnavailable")} lede={unavailable.t("data.noCompany")} />
        : children}
    </AppShell>
  );
}
