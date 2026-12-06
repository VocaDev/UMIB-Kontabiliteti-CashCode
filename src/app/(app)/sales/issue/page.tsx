import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { IssueInvoiceForm } from "@/components/business/issue-invoice";
import { PageHeader } from "@/components/business/parts";
import { issueInvoice } from "@/modules/invoices/issue-actions";
import { getIssueFormData } from "@/modules/invoices/issue-data";
import { addCustomer } from "@/modules/ledger/supplier-actions";

export const generateMetadata = () => pageMetadata("invoice.issue.title");

// "Lësho faturë" (#157, B11): a minimal sales invoice for the signed-in user's company. Posting is for
// admins and accountants (post_invoice), so the owner role sees no form. Not /sales/new, which is #153's.
export default function IssueInvoicePage() {
  return <CompanyPage titleKey="invoice.issue.title" render={async (context, { t }) => (
    <>
      <PageHeader title={t("invoice.issue.title")} lede={t("invoice.issue.lede")} />
      {context.role === "owner"
        ? <p className="text-ink-2">{t("ledger.plain.noRole")}</p>
        : <IssueInvoiceForm data={await getIssueFormData(context)} issueInvoice={issueInvoice} addCustomer={addCustomer} />}
    </>
  )} />;
}
