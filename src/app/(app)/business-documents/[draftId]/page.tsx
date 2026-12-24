import { ChangeDraft } from "@/components/business/change-draft";
import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";

export const generateMetadata = () => pageMetadata("business.documents.change.title");

// "Ndrysho" (#214): corrects a draft the AI wrote, before "Po".
export default async function ChangeDraftPage({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  return <CompanyPage titleKey="business.documents.change.title" render={async (context, { t }) => (
    <>
      <PageHeader title={t("business.documents.change.title")} lede={t("business.documents.change.lede")} />
      <ChangeDraft context={context} draftId={draftId} backHref="/business-documents" backLabel={t("nav.businessDocuments")} t={t} />
    </>
  )} />;
}
