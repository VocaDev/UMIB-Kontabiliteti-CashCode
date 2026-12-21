import { getDocumentsPage } from "../../modules/documents/queries";
import { getDocumentRequests } from "../../modules/documents/requests";
import { CompanyPage } from "../business/data-page";
import { AnswerForm } from "../business/answer-form";
import { DocumentUpload, RefreshWhileReading } from "../business/documents-client";
import { formatDate, monthName } from "../business/i18n";
import { Disclosure, List, Note, PageHeader, Row, Section } from "../business/parts";
import { StatusTag } from "../ui/StatusTag";
import { DocumentList } from "./document-list";
import { formatKosovoDate } from "./month-reports";

export function OwnerDocumentsScreen() {
  return <CompanyPage titleKey="nav.sendDocuments" render={async (context, { t }) => {
    const [{ documents }, requests] = await Promise.all([getDocumentsPage(context), getDocumentRequests(context)]);
    return <>
      <PageHeader title={t("nav.sendDocuments")} lede={t("ceo.documents.lede")} />
      <DocumentUpload key={context.company.id} companyId={context.company.id} />
      <RefreshWhileReading reading={documents.some((document) => document.status === "reading")} />
      <Section title={t("ceo.requests.title")}>
        {requests.length ? <List>{requests.map((request) => {
          const [year, month] = request.month?.split("-").map(Number) ?? [];
          return <Row key={request.id} aside={request.status === "fulfilled"
            ? <StatusTag tone="ok">{t("ceo.requests.done")}</StatusTag> : undefined}>
            <p className="font-medium">{t(request.draft_id ? "ceo.requests.question" : `ceo.requests.${request.kind}`)}{request.month && <> · {monthName(t, { year, month })}</>}</p>
            {request.note && <p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">{request.note}</p>}
            <p className="text-sm text-ink-2">{t("ceo.requests.since", { date: formatKosovoDate(request.created_at) })}</p>
            {request.due_date && <p className="text-sm text-ink-2">{t("ceo.invoices.due", { date: formatDate(request.due_date) })}</p>}
            {request.last_reminded_at && <p className="text-sm text-ink-2">
              {t("ceo.requests.reminded", { date: formatKosovoDate(request.last_reminded_at) })}
            </p>}
            {request.answer && <p className="mt-1 text-sm font-medium wrap-anywhere">{t("ceo.answer.yours")} {request.answer}</p>}
            {/* A question ("Tjetër", or one about a draft) may be answered in words; a bill or a statement needs its file. */}
            {request.status === "open" && request.kind === "other" && <AnswerForm kind="request" id={request.id} />}
            {request.status === "open" && <Disclosure label={t("ceo.requests.upload")}>
              <DocumentUpload companyId={context.company.id} requestId={request.id} />
            </Disclosure>}
          </Row>;
        })}</List> : <Note>{t("ceo.requests.empty")}</Note>}
      </Section>
      <Section title={t("business.documents.recent")}><DocumentList documents={documents} t={t} /></Section>
    </>;
  }} />;
}
