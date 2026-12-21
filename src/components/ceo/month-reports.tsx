import type { getMonthStrip, MonthReport } from "../../modules/periods/owner-queries";
import { formatDate, monthName, type T } from "../business/i18n";
import { List, Note, Row, Section } from "../business/parts";
import { StatusTag } from "../ui/StatusTag";

const kosovoDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade", dateStyle: "short" });
export const formatKosovoDate = (timestamp: string) => formatDate(kosovoDate.format(new Date(timestamp)));

export function MonthStrip({ months, t }: { months: Awaited<ReturnType<typeof getMonthStrip>>; t: T }) {
  return <Section title={t("ceo.months.title", { year: months[0].year })}>
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-(--r-lg) border border-rule-2 bg-rule sm:grid-cols-3 lg:grid-cols-4">
      {months.map((month) => <li key={month.month} className="min-w-0 bg-bg px-3 py-2">
        <p className="text-sm font-medium">{monthName(t, month)}</p>
        <StatusTag tone={month.status === "sealed" ? "ok" : "neutral"}>
          <span className="whitespace-normal">{month.sealed_at
            ? t("ceo.months.sealedOn", { date: formatKosovoDate(month.sealed_at) }) : t("ceo.months.open")}</span>
        </StatusTag>
      </li>)}
    </ul>
  </Section>;
}

export function MonthReports({ reports, t }: { reports: MonthReport[]; t: T }) {
  if (!reports.length) return <Note>{t("ceo.reports.sentEmpty")}</Note>;
  return <List>{reports.map((report) => <Row key={report.id} aside={report.pdfStatus === "done"
    ? <a className="text-sm font-medium text-link underline" href={`/api/export/pdf/${report.pdf_job_id}`}>{t("export.pdf.invoice")}</a>
    : <span className="text-sm text-ink-2">{t(report.pdfStatus === "queued" || report.pdfStatus === "running"
      ? "ceo.reports.sentPreparing" : "ceo.reports.sentUnavailable")}</span>}>
    <p className="font-medium">{monthName(t, report)}</p>
    <p className="text-sm text-ink-2 wrap-anywhere">
      {formatKosovoDate(report.sent_at)}{report.sent_by_name && <> · {report.sent_by_name}</>}
    </p>
    {report.note && <p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">{report.note}</p>}
  </Row>)}</List>;
}
