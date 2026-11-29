import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { OwnerInvoicesScreen } from "@/components/ceo/invoices";
import { InvoicesScreen } from "@/components/firm/invoices";
import { readMode } from "@/components/shell/server";

export const generateMetadata = () => pageMetadata("nav.invoices");

export default async function InvoicesPage() {
  if ((await readMode()) === "owner") return <OwnerInvoicesScreen />;
  return (
    <ForModes modes={["firm"]} titleKey="nav.invoices">
      {(companyId) => <InvoicesScreen companyId={companyId} />}
    </ForModes>
  );
}
