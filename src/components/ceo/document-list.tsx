import type { DocumentItem, DocumentStatus } from "../../modules/documents/types";
import type { T } from "../business/i18n";
import { FailedDocument } from "../business/failed-document";
import type { MessageKey } from "../shell/messages";
import { ListCell, ListRow, ListTable } from "../ui/ListTable";
import { StatusTag, type Tone } from "../ui/StatusTag";

const STATUS: Record<DocumentStatus, [MessageKey, Tone]> = {
  reading: ["ceo.documents.withAccountant", "warn"],
  waiting: ["ceo.documents.withAccountant", "warn"],
  done: ["ceo.documents.recorded", "ok"],
  rejected: ["ceo.documents.rejected", "bad"],
};

const kosovoDate = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Belgrade", day: "2-digit", month: "2-digit", year: "numeric",
});

export function DocumentList({ documents, t }: { documents: DocumentItem[]; t: T }) {
  if (!documents.length) return <p className="text-ink-2">{t("business.documents.none")}</p>;
  return <ListTable columns="minmax(0, 1fr) 7rem 11rem" heads={[t("io.file"), t("export.date"), t("ceo.invoices.status")]}>{documents.map((document) => {
    const [label, tone]: [MessageKey, Tone] = document.failure ? ["business.documents.status.failed", "bad"] : STATUS[document.status];
    return <ListRow key={document.id}>
      <ListCell kind="title">{document.fileName}</ListCell>
      <ListCell>{kosovoDate.format(new Date(document.uploadedAt))}</ListCell>
      <ListCell><StatusTag tone={tone}>{t(label)}</StatusTag></ListCell>
      {document.failure && <ListCell kind="full"><FailedDocument companyId={document.companyId} id={document.id} code={document.failure} /></ListCell>}
    </ListRow>;
  })}</ListTable>;
}
