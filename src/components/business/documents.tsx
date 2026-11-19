// Dokumentet: photographs and files the owner sends, the AI's drafts that wait for an answer,
// and what happened to each document (#110).
import Link from "next/link";
import { StatusTag, type Tone } from "@/components/ui";
import type { MessageKey } from "@/components/shell/messages";
import { DEMO_COMPANY_ID as COMPANY } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { getDocumentsPage, type DocumentStatus } from "@/modules/documents";
import { SIGN_IN_PATH } from "@/modules/tenancy";
import { DocumentUpload, DraftCardView, RefreshWhileReading } from "./documents-client";
import { serverT } from "./i18n";
import { List, Note, PageHeader, Row, Section } from "./parts";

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

export async function DocumentsScreen() {
  const { t } = await serverT();
  // TODO(#109): the company comes from the signed-in user.
  const page = await getDocumentsPage(COMPANY);
  const header = <PageHeader title={t("nav.businessDocuments")} lede={t("business.documents.lede")} />;

  if (!page) {
    return (
      <>
        {header}
        <p className="text-ink-2">
          {t("business.documents.signedOut")}{" "}
          <Link href={SIGN_IN_PATH} className="font-medium text-link underline">
            {t("auth.signIn.submit")}
          </Link>
        </p>
      </>
    );
  }
  const { documents, questions, canPost } = page;

  return (
    <>
      {header}

      <DocumentUpload companyId={COMPANY} />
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
                </Row>
              );
            })}
          </List>
        ) : (
          <p className="text-ink-2">{t("business.documents.none")}</p>
        )}
      </Section>

      <RefreshWhileReading active={documents.some((d) => d.status === "reading")} />
    </>
  );
}
