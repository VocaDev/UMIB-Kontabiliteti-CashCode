import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyPage } from "@/components/business/data-page";
import { pageMetadata } from "@/components/business/i18n";
import { InvoiceDetails, InvoiceEditor } from "@/components/business/invoice-form";
import { PageHeader } from "@/components/business/parts";
import { invoiceFormData, readSalesInvoice } from "@/modules/invoices";
import { invoiceDate, isInvoiceId } from "@/modules/invoices/schema";

export const generateMetadata = () => pageMetadata("business.sales.issue");

export default async function NewSalePage({ searchParams }: PageProps<"/sales/new">) {
  const { invoice: id } = await searchParams;
  if (id !== undefined && !isInvoiceId(id)) notFound();

  return <CompanyPage titleKey="business.sales.issue" render={async (context, { t, lang }) => {
    const { company, role } = context;
    const invoice = id ? await readSalesInvoice(context, id) : null;
    if (id && !invoice) notFound();
    const title = invoice?.status === "posted" ? t("invoice.posted", { number: invoice.number }) :
      t(invoice ? "invoice.draft" : "business.sales.issue");
    return (
      <div className="max-w-3xl">
        <Link href="/sales" className="mb-2 inline-block text-sm text-link underline">{t("business.partner.back")}</Link>
        <PageHeader title={title} lede={company.name} />
        {invoice ? <InvoiceDetails {...{ invoice, lang }} companyId={company.id}
          showVat={company.vat_registered} canPost={role !== "owner"} /> : role === "owner" ?
          <p role="status">{t("ledger.error.KX006")}</p> : await renderEditor()}
      </div>
    );

    async function renderEditor() {
      const date = invoiceDate();
      const [customers, accounts, rates] = await invoiceFormData(context, date);
      return <InvoiceEditor key={company.id} {...{ lang, date, customers, accounts, rates }}
        showVat={company.vat_registered} companyId={company.id} requestId={randomUUID()} />;
    }
  }} />;
}
