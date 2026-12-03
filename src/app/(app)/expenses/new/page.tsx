import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { postDraft, savePlainDraft, saveUnpaidBill } from "@/modules/ledger";
import { getOpenBills, getPlainFormData } from "@/modules/ledger/queries";
import { addSupplier } from "@/modules/ledger/supplier-actions";

export const generateMetadata = () => pageMetadata("ledger.plain.titleExpense");

// "Shkruaj me dorë" (#118): an expense typed by hand, in plain words, for the signed-in user's company.
// Posting is for admins and accountants (post_draft), so the owner role sees no form.
// "Ende s'e kam paguar" shows once the payment functions (#155) are on the database.
export default function NewExpensePage() {
  return <CompanyPage titleKey="ledger.plain.titleExpense" render={async (context, { t }) => (
    <>
      <PageHeader title={t("ledger.plain.titleExpense")} lede={t("ledger.plain.ledeExpense")} />
      {context.role === "owner"
        ? <p className="text-ink-2">{t("ledger.plain.noRole")}</p>
        : <DraftForm layout="plain" mode="expense" data={await getPlainFormData(context, ["in"])}
            savePlainDraft={savePlainDraft} postDraft={postDraft} backHref="/expenses"
            saveUnpaidBill={(await getOpenBills(context)) === null ? undefined : saveUnpaidBill} addSupplier={addSupplier} />}
    </>
  )} />;
}
