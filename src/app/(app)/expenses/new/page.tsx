import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { postDraft, savePlainDraft, saveUnpaidBill } from "@/modules/ledger";
import { getOpenBills, getPlainFormData } from "@/modules/ledger/queries";

export const generateMetadata = () => pageMetadata("ledger.plain.titleExpense");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Shkruaj me dorë" (#118): an expense typed by hand, in plain words, for the signed-in user's company.
// Posting is for admins and accountants (post_draft), so the owner role sees no form.
// "Ende s'e kam paguar" shows once the payment functions (#155) are on the database.
// ?document=<id> is "Plotëso me dorë" on Dokumentet (#110): the entry is linked to that document,
// and posting it marks the document as recorded (post_draft).
export default async function NewExpensePage({ searchParams }: PageProps<"/expenses/new">) {
  const { document } = await searchParams;
  const asked = typeof document === "string" && UUID.test(document) ? document : null;
  return <CompanyPage titleKey="ledger.plain.titleExpense" render={async (context, { t }) => {
    if (context.role === "owner") {
      return <><PageHeader title={t("ledger.plain.titleExpense")} /><p className="text-ink-2">{t("ledger.plain.noRole")}</p></>;
    }
    // Only a document of this company, read through RLS.
    const linked = asked
      ? (await context.db.from("documents").select("id").eq("company_id", context.company.id).eq("id", asked).maybeSingle()).data?.id ?? null
      : null;
    const [data, bills] = await Promise.all([getPlainFormData(context, ["in"]), linked ? null : getOpenBills(context)]);
    return (
      <>
        <PageHeader title={t("ledger.plain.titleExpense")} lede={t("ledger.plain.ledeExpense")} />
        {/* A bill is a purchase invoice, not a draft, so it can't carry the document: only cash or bank here. */}
        <DraftForm layout="plain" mode="expense" data={data} documentId={linked}
          savePlainDraft={savePlainDraft} postDraft={postDraft} backHref={linked ? "/business-documents" : "/expenses"}
          saveUnpaidBill={bills === null ? undefined : saveUnpaidBill} />
      </>
    );
  }} />;
}
