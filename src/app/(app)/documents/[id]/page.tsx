import { notFound } from "next/navigation";
import { formatDate, serverT } from "@/components/business/i18n";
import { LinkButton, List, PageHeader, Row, Section } from "@/components/business/parts";
import { readMode } from "@/components/shell/server";
import { getInboxDocument } from "@/modules/documents/inbox";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export default async function InboxDocumentPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  const [{ id }, { company }, mode, { t }] = await Promise.all([params, searchParams, readMode(), serverT()]);
  if (mode !== "firm" || typeof company !== "string" || !uuid.test(company) || !uuid.test(id)) notFound();
  const item = await getInboxDocument(company, id);
  if (!item) notFound();
  const { document, drafts, entries } = item;
  return <>
    <PageHeader title={document.file_name} lede={item.company.name}>
      <LinkButton href="/documents">{t("nav.documents")}</LinkButton>
    </PageHeader>
    {entries.length > 0 && <Section title={t("nav.journal")}><List>
      {entries.map((entry) => <Row key={entry.id} aside={formatDate(entry.entry_date)}>
        <p className="font-medium">{entry.entry_no}</p><p className="wrap-anywhere">{entry.description}</p>
      </Row>)}
    </List></Section>}
    <Section title={t("firm.inbox.drafts")}>
      {drafts.length ? <List>{drafts.map((draft) => <Row key={draft.id} aside={formatDate(draft.entry_date)}>
        <p className="wrap-anywhere">{draft.description}</p>
        {draft.status === "draft" && <a className="text-link underline" href={"/approve/" + draft.id}>{t("firm.inbox.details")}</a>}
      </Row>)}</List> : <p className="text-ink-2">{t("business.documents.none")}</p>}
    </Section>
  </>;
}
