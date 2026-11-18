import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { InvoicesScreen } from "@/components/firm/invoices";

export const generateMetadata = () => pageMetadata("nav.invoices");

export default function InvoicesPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.invoices">
      {(companyId) => <InvoicesScreen companyId={companyId} />}
    </ForModes>
  );
}
