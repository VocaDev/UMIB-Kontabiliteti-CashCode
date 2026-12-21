import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { Note, PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { readMode } from "@/components/shell/server";
import { getFailedDocument } from "@/modules/documents/failure";
import { documentParam } from "@/modules/documents/schema";
import { recordPlainDraft, saveUnpaidBill } from "@/modules/ledger";
import { getOpenBills, getPlainFormData } from "@/modules/ledger/queries";
import { addSupplier } from "@/modules/ledger/supplier-actions";

export const generateMetadata = () => pageMetadata("ledger.plain.titleExpense");

// "Shkruaj me dorë" (#118): an expense typed by hand, in plain words, for the signed-in user's company.
// Posting is for admins and accountants (record_draft), so the owner role sees no form.
// "Ende s'e kam paguar" shows once the payment functions (#155) are on the database.
// ?document=… (#389, "Shkruaje vetë"): a document the AI couldn't read, attached to what is recorded here.
export default async function NewExpensePage({ searchParams }: PageProps<"/expenses/new">) {
  const [{ document: asked }, mode] = await Promise.all([searchParams, readMode()]);
  return <CompanyPage titleKey="ledger.plain.titleExpense" render={async (context, { t }) => {
    const document = await getFailedDocument(context, documentParam(asked));
    const back = !asked ? "/expenses" : mode === "firm" ? "/documents" : "/business-documents";
    return (
      <>
        <PageHeader title={t("ledger.plain.titleExpense")} lede={t("ledger.plain.ledeExpense")} />
        {document && <div className="mb-6"><Note>
          {t("ledger.plain.document", { name: document.fileName })}{" "}
          <a href={`/api/documents/${document.id}`} target="_blank" rel="noopener" className="font-medium text-link underline">{t("firm.inbox.file")}</a>
        </Note></div>}
        {asked && !document && <div className="mb-6"><Note tone="warn">{t("ledger.plain.documentGone")}</Note></div>}
        {context.role === "owner"
          ? <p className="text-ink-2">{t("ledger.plain.noRole")}</p>
          : <DraftForm layout="plain" mode="expense" data={await getPlainFormData(context, ["in"])} documentId={document?.id ?? null}
              recordPlainDraft={recordPlainDraft} backHref={back}
              saveUnpaidBill={(await getOpenBills(context)) === null ? undefined : saveUnpaidBill} addSupplier={addSupplier} />}
      </>
    );
  }} />;
}
