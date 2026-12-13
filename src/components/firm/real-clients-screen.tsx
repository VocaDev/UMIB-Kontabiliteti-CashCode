// Klientët when the freelance accountant has real clients (#226). The list is resolveCompany's: the
// companies where the user is admin or accountant, read through row security, with the open one marked.
import { readMode } from "@/components/shell/server";
import { getFirmWorkload, resolveCompany } from "@/modules/tenancy/queries";
import { RealClientList } from "./real-clients";
import type { RealClient, WorkloadDeadline } from "./workload";

/** The real clients in freelance mode, or null: another mode, signed out, or no client yet (the demo shows). */
export async function readRealClients(): Promise<RealClient[] | null> {
  if ((await readMode()) !== "firm") return null;
  const context = await resolveCompany();
  if (context.status !== "ready") return null;
  const workloads = await getFirmWorkload(context);
  const byCompany = new Map(workloads.map((workload) => [workload.company_id, workload]));
  return context.memberships.map(({ company, role }) => {
    if (role === "owner") throw new Error("An owner membership cannot appear in the firm client list");
    const workload = byCompany.get(company.id);
    if (!workload) throw new Error(`firm_workload is missing company ${company.id}`);
    const { next_vat_date: nextVatDate, vat_days_left: vatDaysLeft } = workload;
    let deadline: WorkloadDeadline | null = null;
    if (nextVatDate !== null) {
      if (vatDaysLeft === null) throw new Error(`firm_workload returned an incomplete VAT deadline for ${company.id}`);
      deadline = { date: nextVatDate, daysLeft: vatDaysLeft };
    } else if (vatDaysLeft !== null) {
      throw new Error(`firm_workload returned an incomplete VAT deadline for ${company.id}`);
    }
    return {
      id: company.id,
      name: company.name,
      nui: company.nui ?? "",
      color: company.color ?? "var(--link)",
      role,
      open: company.id === context.company.id,
      vatRegistered: company.vat_registered,
      draftsWaiting: workload.drafts_waiting,
      bankLinesOpen: workload.bank_lines_open,
      documentsOpen: workload.documents_open,
      requestsOpen: workload.requests_open,
      monthsOpenBefore: workload.months_open_before,
      deadline,
    };
  });
}

export function RealClientsScreen({ clients }: { clients: RealClient[] }) {
  return <RealClientList clients={clients} />;
}
