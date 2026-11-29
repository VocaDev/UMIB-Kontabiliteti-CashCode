import { notFound } from "next/navigation";
import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { getDraftPrefill } from "@/modules/documents/queries";
import { postDraft, savePlainDraft } from "@/modules/ledger";
import { getPlainFormData } from "@/modules/ledger/queries";

export const generateMetadata = () => pageMetadata("business.documents.editTitle");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Ndrysho" on an AI draft (#110, #157 part D): the plain form, filled with the draft's data.
// Recording saves into the same draft (save_draft with its id) and posts it once.
// Saving and posting are for admins and accountants, so the owner role sees no form.
export default async function ChangeDraftPage({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  if (!UUID.test(draftId)) notFound();
  return <CompanyPage titleKey="business.documents.editTitle" render={async (context, { t }) => {
    if (context.role === "owner") {
      return <><PageHeader title={t("business.documents.editTitle")} /><p className="text-ink-2">{t("ledger.plain.noRole")}</p></>;
    }
    const prefill = await getDraftPrefill(context, draftId);
    if (!prefill) notFound();
    return (
      <>
        <PageHeader title={t("business.documents.editTitle")} lede={t("business.documents.editLede")} />
        <DraftForm layout="plain" mode={prefill.direction === "out" ? "income" : "expense"} initial={prefill.initial}
          data={await getPlainFormData(context, [prefill.direction])}
          savePlainDraft={savePlainDraft} postDraft={postDraft} backHref="/business-documents" />
      </>
    );
  }} />;
}
