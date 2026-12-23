// What the accountant asks the owner for: a document, or an answer in words. Rows for a List on the CEO's
// "Dërgo dokumente", and on Dokumentet of an own business that invited an accountant (#330).
// Relative imports, so vitest can load this file (it has no "@/" alias).
import type { DocumentRequest } from "../../modules/documents/requests";
import { formatKosovoDate } from "../ceo/month-reports";
import { StatusTag } from "../ui/StatusTag";
import { AnswerForm } from "./answer-form";
import { DocumentUpload } from "./documents-client";
import { formatDate, monthName, type T } from "./i18n";
import { Disclosure, Row } from "./parts";

export function DocumentRequestRows({ requests, companyId, t }: { requests: DocumentRequest[]; companyId: string; t: T }) {
  return requests.map((request) => {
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
        <DocumentUpload companyId={companyId} requestId={request.id} />
      </Disclosure>}
    </Row>;
  });
}
