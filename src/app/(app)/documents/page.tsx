import Link from "next/link";
import { pageMetadata, serverT } from "@/components/business/i18n";
import { PageHeader, Section } from "@/components/business/parts";
import { readMode } from "@/components/shell/server";
import { buttonClass, ListCell, ListRow, ListTable, StatusTag, type Tone } from "@/components/ui";
import { getAccountantInbox, inboxStatus, inboxStatuses, type InboxStatus } from "@/modules/documents/inbox";
import { resolveCompany } from "@/modules/tenancy/queries";
import { getDocumentRequests } from "@/modules/documents/requests";
import { DocumentUpload, RefreshWhileReading } from "@/components/business/documents-client";
import { FailedDocument } from "@/components/business/failed-document";
import { NoClients } from "@/components/firm/no-clients";
import { RequestPanel } from "@/components/firm/request-panel";

export const generateMetadata = () => pageMetadata("nav.documents");

const STATUS = {
  failed: ["business.documents.status.failed", "bad"],
  reading: ["business.documents.status.reading", "info"],
  waiting: ["firm.inbox.waiting", "warn"],
  done: ["ceo.documents.recorded", "ok"],
  rejected: ["business.documents.status.rejected", "bad"],
} as const satisfies Record<InboxStatus, readonly [string, Tone]>;

export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const [{ t, lang }, mode, { status }] = await Promise.all([serverT(), readMode(), searchParams]);
  const title = t("nav.documents");
  if (mode !== "firm") return <><PageHeader title={title} /><p>{t("data.companyUnavailable")}</p></>;
  const [groups, context] = await Promise.all([getAccountantInbox().catch(() => null), resolveCompany()]);
  const requests = context.status === "ready" && context.role !== "owner" ? await getDocumentRequests(context) : [];
  if (context.status === "noCompany") return <NoClients title={title} />;
  if (!groups) return <><PageHeader title={title} /><p role="alert" className="text-bad">{t("data.error")}</p></>;
  const selected = inboxStatuses.find((value) => value === status);
  const allDocuments = groups.flatMap(({ documents }) => documents);
  const visible = groups.map(({ company, documents }) => ({
    company, documents: selected ? documents.filter((row) => inboxStatus(row) === selected) : documents,
  })).filter(({ documents }) => documents.length);
  const date = new Intl.DateTimeFormat(lang, { timeZone: "Europe/Belgrade", dateStyle: "short" });
  return <>
    <PageHeader title={title} />
    {/* The papers a client brings to the office: the accountant sends them for the open client. */}
    {context.status === "ready" && context.role !== "owner" && <Section title={t("firm.inbox.upload", { client: context.company.name })}>
      <DocumentUpload key={context.company.id} companyId={context.company.id} />
    </Section>}
    <RefreshWhileReading reading={allDocuments.some((row) => inboxStatus(row) === "reading")} />
    <nav className="flex flex-wrap gap-2" aria-label={title}>
      <Link href="/documents" className={`${buttonClass("soft")} aria-[current]:border-ink-3 aria-[current]:bg-sel`} aria-current={!selected ? "page" : undefined}>
        {t("firm.inbox.all")} ({allDocuments.length})
      </Link>
      {inboxStatuses.map((value) => <Link key={value} href={`/documents?status=${value}`}
        className={`${buttonClass("soft")} aria-[current]:border-ink-3 aria-[current]:bg-sel`} aria-current={selected === value ? "page" : undefined}>
        {t(STATUS[value][0])} ({allDocuments.filter((row) => inboxStatus(row) === value).length})
      </Link>)}
    </nav>
    {!visible.length && <p className="text-ink-2">{t("business.documents.none")}</p>}
    {visible.map(({ company, documents }) => <Section key={company.id} title={company.name} count={documents.length}>
      <ListTable columns="minmax(0, 1fr) 7rem 10rem 14rem" heads={[t("io.file"), t("export.date"), t("ceo.invoices.status"), ""]}>
        {documents.map((document) => <ListRow key={document.id}>
          <ListCell kind="title">{document.file_name}</ListCell>
          <ListCell><time dateTime={document.created_at}>{date.format(new Date(document.created_at))}</time></ListCell>
          <ListCell><StatusTag tone={STATUS[inboxStatus(document)][1]}>{t(STATUS[inboxStatus(document)][0])}</StatusTag></ListCell>
          <ListCell kind="link"><Link href={`/documents/${document.id}?company=${company.id}`}
            className="font-medium text-link underline">{t(document.failure ? "firm.inbox.open" : "firm.inbox.details")}</Link></ListCell>
          {document.failure && <ListCell kind="full"><FailedDocument companyId={company.id} id={document.id} code={document.failure} write="client" /></ListCell>}
        </ListRow>)}
      </ListTable>
    </Section>)}
    {context.status === "ready" && context.role !== "owner" && <RequestPanel key={context.company.id} companyId={context.company.id} companyName={context.company.name} requests={requests} />}
  </>;
}
