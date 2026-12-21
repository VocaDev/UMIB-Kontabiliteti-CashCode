import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { serverT } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { AppShell } from "@/components/shell/app-shell";
import type { Mode } from "@/components/shell/nav-config";
import { workloadBadges } from "@/components/shell/real-badges";
import { readCompanyCookie, readMode } from "@/components/shell/server";
import type { ShellUser } from "@/components/shell/sidebar";
import { getPlatformCounts, isPlatformAdmin } from "@/modules/admin";
import { resolveBusinessPeriod } from "@/modules/periods";
import { OWN_HOME_PATH } from "@/modules/tenancy/home";
import { getBusinessSession, getFirmWorkload, resolveCompany, type CompanyContext } from "@/modules/tenancy/server";

/** The signed-in person at the bottom of the sidebar: the name in the profile, or the email while it has none. */
async function readUser(mode: Mode, membership: CompanyContext["role"] | null): Promise<ShellUser | null> {
  const session = await getBusinessSession();
  if (!session) return null;
  const { data } = await session.db.from("profiles").select("full_name").eq("id", session.user.id)
    .maybeSingle<{ full_name: string | null }>();
  const name = data?.full_name?.trim() || session.user.email;
  if (!name) return null;
  return {
    name,
    initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(),
    role: mode === "admin" ? "user.platformAdmin" : membership ? `people.role.${membership}`
      : mode === "firm" ? "user.freelance" : "user.businessOwner",
  };
}

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const mode = await readMode();
  // The mode is a cookie anyone can write, so the Admin menu asks the database (#243). Not the platform
  // admin: his own home, which also puts his own mode back.
  const platformAdmin = await isPlatformAdmin().catch(() => false);
  if (mode === "admin" && !platformAdmin) redirect(OWN_HOME_PATH);

  // The open company of the mode: the freelance accountant's client (#226), or the user's own company.
  const resolved = mode === "admin" ? null : await resolveCompany().catch(() => null);
  const company = resolved?.status === "ready" ? resolved : null;
  const [user, period, workload, platformCounts, cookie] = await Promise.all([
    readUser(mode, company?.role ?? null).catch(() => null),
    // The open company's own months for the period picker, so its books and the picker agree.
    company ? resolveBusinessPeriod().catch(() => null) : null,
    company && mode === "firm" ? getFirmWorkload(company).catch(() => null) : null,
    mode === "admin" ? getPlatformCounts().catch(() => null) : null,
    readCompanyCookie(mode),
  ]);
  const months = period?.status === "ready" ? { period: period.period, periods: period.periods } : null;
  const business = company && mode !== "firm" ? {
    company: company.company,
    role: company.role,
    companies: company.memberships.map(({ company }) => ({ id: company.id, name: company.name })),
    period: months?.period ?? null,
    periods: months?.periods ?? [],
  } : null;
  const firmClients = company && mode === "firm" ? company.memberships.map(({ company }) => ({
    id: company.id, name: company.name, short: company.name, nui: company.nui ?? "", color: company.color ?? "var(--link)",
  })) : [];
  const unavailable = mode === "owner" && resolved?.status === "noCompany" ? await serverT() : null;
  return (
    <AppShell server={{ mode, companyId: company?.company.id ?? null, cookie }} user={user}
      badges={workload && company ? workloadBadges(workload, company.company.id) : {}}
      business={business} firmClients={firmClients} platformAdmin={platformAdmin} platformCounts={platformCounts}
      firmPeriods={mode === "firm" ? months : null}>
      {unavailable
        ? <PageHeader title={unavailable.t("data.companyUnavailable")} lede={unavailable.t("data.noCompany")} />
        : children}
    </AppShell>
  );
}
