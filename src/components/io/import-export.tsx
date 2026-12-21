import { BackupSection } from "../business/backup";
import { formatDate, monthName, type T } from "../business/i18n";
import { ExportLink } from "../business/export-link";
import { LinkButton, List, Note, PageHeader, Row, Section } from "../business/parts";
import { PdfButton, PdfStatus } from "../business/pdf-export";
import type { Lang, MessageKey } from "../shell/messages";
import { buttonClass } from "../ui";
import { getRecentImports } from "../../modules/io";
import { getChart } from "../../modules/ledger/queries";
import { periodKey } from "../../modules/periods/calendar";
import type { PeriodContext } from "../../modules/periods/queries";

const PAGE = "/import-export";
const imports = [
  { kind: "bank_statement", path: "/business-bank/import", template: "bank-statement.csv" },
  { kind: "chart_of_accounts", path: "/chart-of-accounts/import", template: "chart-of-accounts.csv" },
  { kind: "opening_balances", path: "/import-export/opening-balances", template: "opening-balances.csv" },
] as const;
const statuses = {
  uploading: "io.hub.uploading", reading: "io.hub.reading", ready: "io.hub.ready",
  confirmed: "io.hub.confirmed", cancelled: "io.hub.cancelled", failed: "io.hub.failed",
} as const satisfies Record<string, MessageKey>;

export async function ImportExportScreen({ context, t, lang, pdf, backup }: {
  context: PeriodContext; t: T; lang: Lang; pdf?: string; backup?: string;
}) {
  const { company, role, period } = context;
  const [{ balances }, recent] = await Promise.all([getChart(context), getRecentImports(context)]);
  const month = monthName(t, period);
  return <>
    <PageHeader title={t("nav.importExport")} lede={t("io.hub.period", { company: company.name, month })} />
    <Section title={t("io.hub.import")}>
      {role === "owner" ? <Note>{t("io.blocked.role")}</Note> : <List>
        {imports.map(({ kind, path, template }) => <Row key={kind} aside={<div className="flex flex-wrap gap-2">
          <a href={`/templates/${template}`} download className={buttonClass("soft")}>{t("io.hub.template")}</a>
          {path && <LinkButton href={path}>{t("io.hub.start")}</LinkButton>}
        </div>}>
          <p className="font-medium">{t(kind === "opening_balances" ? "io.hub.opening" : `io.title.${kind}`)}</p>
          <p className="text-sm text-ink-2">{t(`io.lede.${kind}`)}</p>
        </Row>)}
      </List>}
    </Section>

    <Section title={t("io.hub.export")}>
      <List>
        <Row aside={<ExportLink path="/api/export/journal" period={period} params={{ company: company.id }}>{t("export.journal")}</ExportLink>}>
          <p className="font-medium">{t("nav.journal")}</p><p className="text-sm text-ink-2">{t("io.hub.journal", { month })}</p>
        </Row>
        <Row aside={<ExportLink path="/api/export/trial-balance" period={period} params={{ company: company.id }}>{t("export.trialBalance")}</ExportLink>}>
          <p className="font-medium">{t("io.hub.trialBalance")}</p><p className="text-sm text-ink-2">{t("io.hub.trial", { month })}</p>
        </Row>
        <Row>
          <p className="font-medium">{t("io.hub.accountCard")}</p>
          <p className="text-sm text-ink-2">{t("io.hub.account", { month })}</p>
          {balances.length > 0 && <form action="/api/export/account-card" className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="company" value={company.id} />
            <input type="hidden" name="period" value={periodKey(period)} />
            <label className="min-w-0 max-w-full text-sm">{t("books.account")}
              <select className="block h-10 max-w-full rounded-(--r) border border-input bg-field px-2" name="account" required>
                <option value="">{t("io.hub.chooseAccount")}</option>
                {balances.map((account) => <option key={account.code} value={account.code}>
                  {account.code} · {lang === "sq" ? account.nameSq : account.nameEn}
                </option>)}
              </select>
            </label>
            <button type="submit" className={buttonClass("soft")}>{t("io.hub.downloadCsv")}</button>
          </form>}
        </Row>
        {company.vat_registered && <Row>
          <p className="font-medium">{t("io.hub.vatBooks")}</p>
          <p className="text-sm text-ink-2">{t("io.hub.vat", { month })}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["sales", "purchases"] as const).flatMap((book) =>
              (["csv", "xlsx"] as const).map((format) => <ExportLink key={`${book}:${format}`}
                path="/api/export/vat-books" period={period} params={{ company: company.id, book, format }}>
                {t(`io.hub.${book}`)} · {format === "csv" ? "CSV" : "Excel"}
              </ExportLink>))}
          </div>
        </Row>}
        <Row aside={<PdfButton kind="reports" target={period.id} back={PAGE} label={t("export.pdf.reports")} />}>
          <p className="font-medium">{t("nav.reports")}</p><p className="text-sm text-ink-2">{t("io.hub.reports", { month })}</p>
          <PdfStatus context={context} jobId={pdf} back={PAGE} t={t} />
        </Row>
      </List>
    </Section>
    {role === "admin" && <BackupSection jobId={backup} t={t} back={PAGE} />}
    <Section title={t("io.hub.recent")}>
      {recent.length ? <List>{recent.map((batch) => <Row key={batch.id} aside={t(statuses[batch.status])}>
        <p className="font-medium wrap-anywhere">{batch.file_name}</p>
        <time className="text-sm text-ink-2" dateTime={batch.created_at}>{formatDate(batch.created_at)}</time>
      </Row>)}</List> : <p className="text-ink-2">{t("io.hub.noRecent")}</p>}
    </Section>
  </>;
}
