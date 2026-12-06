import type { DocumentItem, DocumentStatus } from "../../modules/documents/types";
import type { T } from "../business/i18n";
import { List, Row } from "../business/parts";
import type { MessageKey } from "../shell/messages";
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
  return <List>{documents.map((document) => {
    const [label, tone] = STATUS[document.status];
    return <Row key={document.id} aside={<StatusTag tone={tone}>{t(label)}</StatusTag>}>
      <p className="font-medium wrap-anywhere">{document.fileName}</p>
      <p className="text-sm text-ink-2">{kosovoDate.format(new Date(document.uploadedAt))}</p>
    </Row>;
  })}</List>;
}
