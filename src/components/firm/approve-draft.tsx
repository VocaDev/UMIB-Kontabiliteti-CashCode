// Për miratim (#181), one draft opened: the document on one side and the draft on the other, with
// Po / Ndrysho / Jo / Pse? and "Pyet pronarin". Once it is answered it leaves the queue, and this page
// says so with a way back.
import { serverT } from "@/components/business/i18n";
import { LinkButton, Note, PageHeader } from "@/components/business/parts";
import { ChangeDraft } from "@/components/business/change-draft";
import { DraftCardView } from "@/components/business/documents-client";
import { formatMoney } from "@/lib/money";
import { approveHref } from "@/modules/documents/approval-groups";
import { getApprovalDraft, type ApprovalDocument } from "@/modules/documents/approvals";
import { resolveCompany } from "@/modules/tenancy/queries";
import { DraftNotice } from "../business/draft-notice";
import { AskOwner, CheckFailed } from "./approve-client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function ApproveDraftScreen({ draftId, clientId }: { draftId: string; clientId?: string }) {
  const { t } = await serverT();
  const context = await resolveCompany().catch(() => null);
  const found = context?.status === "ready" && UUID.test(draftId)
    ? await getApprovalDraft(context.db, context.memberships, draftId) : null;
  const back = <LinkButton href={approveHref(clientId)}>{t("approve.open.back")}</LinkButton>;
  if (!found) {
    return (
      <>
        <PageHeader title={t("nav.approve")}>{back}</PageHeader>
        <DraftNotice />
        <Note>{t("approve.open.gone")}</Note>
      </>
    );
  }
  const { client, draft, document } = found;
  const question = draft.question
    ?? t("approve.ask.default", { partner: draft.partnerName, amount: formatMoney(draft.amount) });
  return (
    <>
      <PageHeader title={draft.partnerName} lede={t("approve.open.lede", { client: client.name })}>{back}</PageHeader>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section aria-label={t("approve.open.document")} className="min-w-0">
          <DocumentPane document={document} t={t} />
        </section>
        <section aria-label={t("approve.open.draft")} className="min-w-0">
          <DraftNotice />
          <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
            <DraftCardView draft={draft} canPost primary firm>{draft.checkFailed && <CheckFailed />}</DraftCardView>
          </ul>
          <AskOwner draftId={draft.id} question={question} waiting={draft.asked?.some((q) => q.waiting) ?? false} />
        </section>
      </div>
    </>
  );
}

/** "Ndrysho" from Për miratim (#330): the document beside the form that corrects its draft, of any client. */
export async function ApproveChangeScreen({ draftId }: { draftId: string }) {
  const { t } = await serverT();
  const context = await resolveCompany().catch(() => null);
  const found = context?.status === "ready" && UUID.test(draftId)
    ? await getApprovalDraft(context.db, context.memberships, draftId) : null;
  const member = context?.status === "ready" ? context.memberships.find((m) => m.company.id === found?.client.id) : undefined;
  if (context?.status !== "ready" || !found || !member) return ApproveDraftScreen({ draftId });
  const back = approveHref(undefined, draftId);
  return (
    <>
      <PageHeader title={t("business.documents.change.title")} lede={t("approve.open.lede", { client: found.client.name })}>
        <LinkButton href={back}>{t("approve.open.back")}</LinkButton>
      </PageHeader>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section aria-label={t("approve.open.document")} className="min-w-0"><DocumentPane document={found.document} t={t} /></section>
        <section aria-label={t("approve.open.draft")} className="min-w-0">
          <ChangeDraft context={{ db: context.db, company: member.company, role: member.role }} draftId={draftId} backHref={back}
            backLabel={t("approve.open.back")} doneHref={approveHref()} t={t} />
        </section>
      </div>
    </>
  );
}

function DocumentPane({ document, t }: { document: ApprovalDocument | null; t: Awaited<ReturnType<typeof serverT>>["t"] }) {
  if (!document) return <Note>{t("approve.open.noDocument")}</Note>;
  const href = `/api/documents/${document.id}`;
  if (document.mimeType.startsWith("image/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a private file of this site, not a static asset
      <img src={href} alt={t("approve.open.image", { name: document.fileName })} className="w-full rounded-(--r-lg) border border-rule-2" />
    );
  }
  return (
    <div className="rounded-(--r-lg) border border-rule-2 p-4">
      <p className="text-sm font-medium wrap-anywhere">{document.fileName}</p>
      <a href={href} target="_blank" rel="noopener" className="mt-2 inline-block text-sm text-link underline">{t("approve.open.pdf")}</a>
    </div>
  );
}
