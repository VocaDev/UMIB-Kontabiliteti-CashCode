import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { VatScreen } from "@/components/firm/vat";

export const generateMetadata = () => pageMetadata("nav.vat");

export default function VatPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.vat">
      {(companyId) => <VatScreen companyId={companyId} />}
    </ForModes>
  );
}
