import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerInvoicesScreen } from "@/components/ceo/invoices";
import { InvoicesScreen } from "@/components/firm/invoices";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.invoices");

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  if ((await readMode()) === "owner") {
    const { tab, status, q, sort } = await searchParams;
    return <OwnerInvoicesScreen tab={typeof tab === "string" ? tab : undefined}
      filter={typeof status === "string" ? status : undefined} search={typeof q === "string" ? q : undefined}
      sortBy={typeof sort === "string" ? sort : undefined} />;
  }
  return (
    <ForModes modes={["firm"]} titleKey="nav.invoices">
      {(companyId) => <InvoicesScreen companyId={companyId} />}
    </ForModes>
  );
}
