// Dokumentet: photographs and files the owner sends, and what the AI read from them.
import { StatusTag } from "@/components/ui";
import { DEMO_COMPANY_ID as COMPANY, getDocuments } from "@/lib/demo";
import { formatMoney } from "@/lib/money";
import { formatDate, serverT } from "./i18n";
import { DisabledActions, List, Note, PageHeader, Row, Section } from "./parts";

const STATUS = {
  reading: ["business.documents.status.reading", "neutral"],
  waiting: ["business.documents.status.waiting", "warn"],
  recorded: ["business.documents.status.recorded", "ok"],
} as const;

export async function DocumentsScreen() {
  const { t } = await serverT();
  const docs = await getDocuments(COMPANY);

  return (
    <>
      <PageHeader title={t("nav.businessDocuments")} lede={t("business.documents.lede")} />

      <div className="rounded-(--r-lg) border border-dashed border-input p-6 text-center">
        <p className="font-medium">{t("business.documents.drop")}</p>
        <p className="mt-1 text-sm text-ink-2">{t("business.documents.rules")}</p>
        <div className="mt-4 flex justify-center">
          {/* TODO(#78): the photo upload. "Fotografo" opens the camera on a phone, the other a file picker. */}
          <DisabledActions labels={[t("business.documents.takePhoto"), t("business.documents.chooseFile")]} reason={t("business.reason.upload")} />
        </div>
      </div>
      <Note>{t("business.documents.zReport")}</Note>

      <Section title={t("business.documents.recent")} count={docs.length}>
        {docs.length ? (
          <List>
            {docs.map((doc) => {
              const [date, time] = doc.sentAt.split("T");
              const [label, tone] = STATUS[doc.status];
              return (
                <Row key={doc.id} aside={<StatusTag tone={tone}>{t(label)}</StatusTag>}>
                  <span className="block font-medium break-all">{doc.fileName}</span>
                  <span className="block text-sm text-ink-2">{t("business.documents.sent", { date: formatDate(date), time })}</span>
                  {doc.readAs && (
                    <span className="block text-sm">
                      {t("business.documents.read", { partner: doc.readAs.partnerName, amount: formatMoney(doc.readAs.amount) })}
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
}
