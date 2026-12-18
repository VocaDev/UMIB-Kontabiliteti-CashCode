// Për miratim (#181): what the AI prepared for every client of the freelance accountant, grouped by
// client, then safe / needs your decision / for the owner. Nothing posts without a click here.
import { pickClient } from "@/modules/documents/approval-groups";
import { approvalClients, getApprovalQueue } from "@/modules/documents/approvals";
import { resolveCompany } from "@/modules/tenancy/queries";
import { ApproveQueue } from "./approve-client";

export async function ApproveScreen({ clientId }: { clientId?: string }) {
  const context = await resolveCompany().catch(() => null);
  const clients = context?.status === "ready" ? await getApprovalQueue(context.db, context.memberships) : [];
  const options = context?.status === "ready" ? approvalClients(context.memberships) : [];
  return <ApproveQueue clients={clients} options={options} selected={pickClient(options, clientId)} />;
}
