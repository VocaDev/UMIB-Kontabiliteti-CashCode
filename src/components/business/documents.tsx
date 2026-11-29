// Dokumentet: photographs and files the owner sends, the AI's drafts that wait for an answer,
// and what happened to each document (#110).
import { StatusTag, type Tone } from "@/components/ui";
import type { MessageKey } from "@/components/shell/messages";
import { formatMoney } from "@/lib/money";
import { getDocumentsPage, type DocumentStatus } from "@/modules/documents";
import { CompanyPage } from "./data-page";
import { DocumentUpload, DraftCardView } from "./documents-client";
import { LinkButton, List, Note, PageHeader, Row, Section } from "./parts";

const STATUS: Record<DocumentStatus, [MessageKey, Tone]> = {
  reading: ["business.documents.status.reading", "neutral"],
  waiting: ["business.documents.status.waiting", "warn"],
  done: ["business.documents.status.recorded", "ok"],
  rejected: ["business.documents.status.rejected", "bad"],
};

// Upload times are shown in Kosovo time: "28.10.2026" and "19:05".
const KOSOVO = { timeZone: "Europe/Belgrade" } as const;
const day = new Intl.DateTimeFormat("de-DE", { ...KOSOVO, day: "2-digit", month: "2-digit", year: "numeric" });
const clock = new Intl.DateTimeFormat("de-DE", { ...KOSOVO, hour: "2-digit", minute: "2-digit", hour12: false });

export function DocumentsScreen() {
  return <CompanyPage titleKey="nav.businessDocuments" render={async (context, { t }) => {
    const { documents, questions, canPost } = await getDocumentsPage(context);

    return (
      <>
        <PageHeader title={t("nav.businessDocuments")} lede={t("business.documents.lede")} />

        <DocumentUpload companyId={context.company.id} />
        {/* AI reading is not on in the MVP (#157): uploads are kept, and the owner types them by hand. */}
        <Note>{t("business.documents.aiOff")}</Note>
        <Note>{t("business.documents.zReport")}</Note>

        <Section title={t("business.summary.attention")} count={questions.length}>
          {questions.length ? (
            <ul className="divide-y divide-rule rounded-(--r-lg) border border-rule">
              {questions.map((d) => (
                <DraftCardView key={d.id} draft={d} canPost={canPost} />
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">{t("business.documents.noDrafts")}</p>
          )}
        </Section>

        <Section title={t("business.documents.recent")} count={documents.length}>
          {documents.length ? (
            <List>
              {documents.map((doc) => {
                const [label, tone] = STATUS[doc.status];
                const sent = new Date(doc.uploadedAt);
                const draft = questions.find((d) => d.documentId === doc.id);
                // The fallback when reading failed or found nothing: type the document by hand, linked to it.
                const manual = canPost && !draft?.hasLines && (doc.status === "reading" || doc.status === "waiting");
                return (
                  <Row key={doc.id} aside={<StatusTag tone={tone}>{t(label)}</StatusTag>}>
                    <span className="block font-medium break-all">{doc.fileName}</span>
                    <span className="block text-sm text-ink-2">
                      {t("business.documents.sent", { date: day.format(sent), time: clock.format(sent) })}
                    </span>
                    {draft && (
                      <span className="block text-sm">
                        {t("business.documents.read", { partner: draft.partnerName, amount: formatMoney(draft.amount) })}
                      </span>
                    )}
                    {manual && (
                      <span className="mt-2 block">
                        <LinkButton href={`/expenses/new?document=${doc.id}`}>{t("business.documents.manual")}</LinkButton>
                      </span>
                    )}
                  </Row>
                );
              })}
            </List>
          ) : (
            <p className="text-ink-2">{t("business.documents.none")}</p>
          )}
        </Section>
      </>
    );
  }} />;
}
