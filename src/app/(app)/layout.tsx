import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { resolveBusinessPeriod } from "@/modules/periods/queries";
import { readMode } from "@/components/shell/server";

// Every page in the (app) group is shown inside the app frame.
export default async function ShellLayout({ children }: { children: ReactNode }) {
  const mode = await readMode();
  const business = mode === "business" ? await resolveBusinessPeriod().catch(() => null) : null;
  const context = business?.status === "ready"
    ? { company: business.company, role: business.role, period: business.period, periods: business.periods }
    : null;
  return <AppShell initialMode={mode} business={context}>{children}</AppShell>;
}
