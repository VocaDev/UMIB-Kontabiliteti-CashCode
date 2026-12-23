// Dokumentet: photographs and files the owner sends, the AI's drafts that wait for an answer,
// and what happened to each document (#110).
import { ListCell, ListRow, ListTable, StatusTag, type Tone } from "@/components/ui";
import type { MessageKey } from "@/components/shell/messages";
import { formatMoney } from "@/lib/money";
import { getDocumentsPage, type DocumentStatus } from "@/modules/documents";
import { getDocumentRequests } from "@/modules/documents/requests";
import { CompanyPage } from "./data-page";
import { DocumentUpload, DraftCardView, RefreshWhileReading } from "./documents-client";
import { DocumentRequestRows } from "./document-requests";
import { DraftNotice } from "./draft-notice";
import { FailedDocument } from "./failed-document";
import { List, Note, PageHeader, Section } from "./parts";

const STATUS: Record<DocumentStatus, [MessageKey, Tone]> = {
  reading: ["business.documents.status.reading", "neutral"],
  waiting: ["business.documents.status.waiting", "warn"],
  done: ["business.documents.status.recorded", "ok"],
  rejected: ["business.documents.status.rejected", "bad"],
};

/** The AI couldn't read it (#389). */
const FAILED: [MessageKey, Tone] = ["business.documents.status.failed", "bad"];

// Upload times are shown in Kosovo time: "28.10.2026" and "19:05".
const KOSOVO = { timeZone: "Europe/Belgrade" } as const;
const day = new Intl.DateTimeFormat("de-DE", { ...KOSOVO, day: "2-digit", month: "2-digit", year: "numeric" });
const clock = new Intl.DateTimeFormat("de-DE", { ...KOSOVO, hour: "2-digit", minute: "2-digit", hour12: false });

export function DocumentsScreen() {
  return <CompanyPage titleKey="nav.businessDocuments" render={async (context, { t }) => {
    const [{ documents, questions, canPost }, asked] = await Promise.all([
      getDocumentsPage(context), context.role === "accountant" ? [] : getDocumentRequests(context),
    ]);
    // What an invited accountant asks for. A question about a draft that still waits is answered on its card.
    const requests = asked.filter(({ draft_id }) => !draft_id || !questions.some(({ id }) => id === draft_id));

    return (
      <>
        <PageHeader title={t("nav.businessDocuments")} lede={t("business.documents.lede")} />

        <DocumentUpload companyId={context.company.id} />
        <RefreshWhileReading reading={documents.some((doc) => doc.status === "reading")} />
        <Note>{t("business.documents.zReport")}</Note>

        {requests.length > 0 && (
          <Section title={t("ceo.requests.title")} count={requests.filter(({ status }) => status === "open").length}>
            <List><DocumentRequestRows requests={requests} companyId={context.company.id} t={t} /></List>
          </Section>
        )}

        <Section title={t("business.summary.attention")} count={questions.length}>
          <DraftNotice />
          {questions.length ? (
            <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule-2">
              {questions.map((d) => (
                <DraftCardView key={d.id} draft={d} canPost={canPost} answerable={context.role !== "accountant"} />
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">{t("business.documents.noDrafts")}</p>
          )}
        </Section>

        <Section title={t("business.documents.recent")} count={documents.length}>
          {documents.length ? (
            <ListTable columns="minmax(0, 1fr) 15rem 11rem" heads={[t("io.file"), t("export.date"), t("ceo.invoices.status")]}>
              {documents.map((doc) => {
                const [label, tone] = doc.failure ? FAILED : STATUS[doc.status];
                const sent = new Date(doc.uploadedAt);
                const draft = questions.find((d) => d.documentId === doc.id);
                return (
                  <ListRow key={doc.id}>
                    <ListCell kind="title">
                      {doc.fileName}
                      {draft && (
                        <span className="block text-[13px] font-normal text-ink-2">
                          {t("business.documents.read", { partner: draft.partnerName, amount: formatMoney(draft.amount) })}
                        </span>
                      )}
                    </ListCell>
                    <ListCell>{t("business.documents.sent", { date: day.format(sent), time: clock.format(sent) })}</ListCell>
                    <ListCell><StatusTag tone={tone}>{t(label)}</StatusTag></ListCell>
                    {/* The form posts through record_draft, for the admin and the accountant only. */}
                    {doc.failure && <ListCell kind="full"><FailedDocument companyId={doc.companyId} id={doc.id} code={doc.failure}
                      write={context.role === "owner" ? undefined : "here"} /></ListCell>}
                  </ListRow>
                );
              })}
            </ListTable>
          ) : (
            <p className="text-ink-2">{t("business.documents.none")}</p>
          )}
        </Section>
      </>
    );
  }} />;
}
