import { getDocumentsPage } from "../../modules/documents/queries";
import { getDocumentRequests } from "../../modules/documents/requests";
import { CompanyPage } from "../business/data-page";
import { DocumentRequestRows } from "../business/document-requests";
import { DocumentUpload, RefreshWhileReading } from "../business/documents-client";
import { List, Note, PageHeader, Section } from "../business/parts";
import { DocumentList } from "./document-list";

export function OwnerDocumentsScreen() {
  return <CompanyPage titleKey="nav.sendDocuments" render={async (context, { t }) => {
    const [{ documents }, requests] = await Promise.all([getDocumentsPage(context), getDocumentRequests(context)]);
    return <>
      <PageHeader title={t("nav.sendDocuments")} lede={t("ceo.documents.lede")} />
      <DocumentUpload key={context.company.id} companyId={context.company.id} />
      <RefreshWhileReading reading={documents.some((document) => document.status === "reading")} />
      <Section title={t("ceo.requests.title")}>
        {requests.length ? <List><DocumentRequestRows requests={requests} companyId={context.company.id} t={t} /></List> : <Note>{t("ceo.requests.empty")}</Note>}
      </Section>
      <Section title={t("business.documents.recent")}><DocumentList documents={documents} t={t} /></Section>
    </>;
  }} />;
}
