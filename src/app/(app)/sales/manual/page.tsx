import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { PageHeader } from "@/components/business/parts";
import { DraftForm } from "@/components/ledger/draft-form";
import { issueInvoice } from "@/modules/invoices/issue-actions";
import { postDraft, savePlainDraft } from "@/modules/ledger";
import { getPlainFormData } from "@/modules/ledger/queries";
import { addCustomer } from "@/modules/ledger/supplier-actions";

export const generateMetadata = () => pageMetadata("ledger.plain.titleIncome");

// Income by hand (#157, part B): a sale without an invoice, paid in cash or into the bank, with
// 18%, 8% or no VAT. Sale categories only. Posting is for admins and accountants (post_draft),
// so the owner role sees no form.
// "Ende s'është paguar" (B95) makes it an open sales invoice to a customer, collected later with "Arkëto".
export default function NewIncomePage() {
  return <CompanyPage titleKey="ledger.plain.titleIncome" render={async (context, { t }) => (
    <>
      <PageHeader title={t("ledger.plain.titleIncome")} lede={t("ledger.plain.ledeIncome")} />
      {context.role === "owner"
        ? <p className="text-ink-2">{t("ledger.plain.noRole")}</p>
        : <DraftForm layout="plain" mode="income" data={await getPlainFormData(context, ["out"])}
            savePlainDraft={savePlainDraft} postDraft={postDraft} issueUnpaidSale={issueInvoice} addCustomer={addCustomer}
            backHref="/sales" />}
    </>
  )} />;
}
