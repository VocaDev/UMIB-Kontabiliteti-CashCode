import Link from "next/link";
import { CompanyPage } from "@/components/business/data-page";
import { DraftChangeForm } from "@/components/business/draft-change";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { getDraftToChange } from "@/modules/documents/change";
import { changeDraft } from "@/modules/documents/change-actions";

export const generateMetadata = () => pageMetadata("business.documents.change.title");
const BACK = "/business-documents";

// "Ndrysho" (#214): corrects a draft the AI wrote, before "Po". A draft that was answered, another
// company's, or one the plain form can't hold gets the same sentence, with the way back.
export default async function ChangeDraftPage({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  return <CompanyPage titleKey="business.documents.change.title" render={async (context, { t }) => {
    const found = await getDraftToChange(context, draftId);
    return (
      <>
        <PageHeader title={t("business.documents.change.title")} lede={t("business.documents.change.lede")} />
        {found ? <DraftChangeForm draft={found.draft} data={found.form} changeDraft={changeDraft} backHref={BACK} /> : (
          <p className="text-ink-2">{t("business.documents.change.none")}{" "}
            <Link href={BACK} className="text-link underline">{t("nav.businessDocuments")}</Link></p>
        )}
      </>
    );
  }} />;
}
