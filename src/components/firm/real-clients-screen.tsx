// Klientët when the freelance accountant has real clients (#226). The list is resolveCompany's: the
// companies where the user is admin or accountant, read through row security, with the open one marked.
import { serverT } from "@/components/business/i18n";
import { LinkButton, PageHeader } from "@/components/business/parts";
import { readMode } from "@/components/shell/server";
import { resolveCompany } from "@/modules/tenancy/queries";
import { RealClientList, type RealClient } from "./real-clients";

/** The real clients in freelance mode, or null: another mode, signed out, or no client yet (the demo shows). */
export async function readRealClients(): Promise<RealClient[] | null> {
  if ((await readMode()) !== "firm") return null;
  const context = await resolveCompany().catch(() => null);
  if (context?.status !== "ready") return null;
  return context.memberships.map(({ company, role }) => ({
    id: company.id, name: company.name, nui: company.nui ?? "", color: company.color ?? "var(--link)",
    role: role === "admin" ? "admin" : "accountant", open: company.id === context.company.id,
  }));
}

export async function RealClientsScreen({ clients }: { clients: RealClient[] }) {
  const { t } = await serverT();
  return (
    <>
      <PageHeader title={t("nav.clients")} lede={t("firm.real.lede", { count: clients.length })}>
        <LinkButton href="/clients/new" variant="primary">{t("clientNew.cta")}</LinkButton>
      </PageHeader>
      <RealClientList clients={clients} />
    </>
  );
}
