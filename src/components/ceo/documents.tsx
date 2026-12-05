import { getDocumentsPage } from "../../modules/documents/queries";
import { CompanyPage } from "../business/data-page";
import { DocumentUpload } from "../business/documents-client";
import { PageHeader, Section } from "../business/parts";
import { DocumentList } from "./document-list";

export function OwnerDocumentsScreen() {
  return <CompanyPage titleKey="nav.sendDocuments" render={async (context, { t }) => {
    const { documents } = await getDocumentsPage(context);
    return <>
      <PageHeader title={t("nav.sendDocuments")} lede={t("ceo.documents.lede")} />
      <DocumentUpload key={context.company.id} companyId={context.company.id} />
      <Section title={t("business.documents.recent")}><DocumentList documents={documents} t={t} /></Section>
    </>;
  }} />;
}
