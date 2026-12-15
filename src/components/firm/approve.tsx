// Për miratim (#181): what the AI prepared for every client of the freelance accountant, grouped by
// client, then safe / needs your decision / for the owner. Nothing posts without a click here.
import { serverT } from "@/components/business/i18n";
import { Note, PageHeader } from "@/components/business/parts";
import { getApprovalQueue } from "@/modules/documents/approvals";
import { resolveCompany } from "@/modules/tenancy/queries";
import { ApproveQueue } from "./approve-client";

export async function ApproveScreen({ clientId }: { clientId?: string }) {
  const { t } = await serverT();
  const context = await resolveCompany().catch(() => null);
  const clients = context?.status === "ready" ? await getApprovalQueue(context.db, context.memberships) : [];
  if (!clients.length) {
    return (
      <>
        <PageHeader title={t("nav.approve")} lede={t("approve.lede")} />
        <Note>{t("approve.empty")}</Note>
      </>
    );
  }
  // A client id that isn't in the list (another user's link, a client with nothing waiting) shows them all.
  const selected = clients.some((client) => client.id === clientId) ? clientId : undefined;
  return <ApproveQueue clients={clients} selected={selected} />;
}
