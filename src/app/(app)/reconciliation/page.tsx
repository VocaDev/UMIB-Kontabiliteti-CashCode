import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ReconciliationScreen } from "@/components/firm/bank";

export const generateMetadata = () => pageMetadata("nav.reconciliation");

export default function ReconciliationPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.reconciliation">
      {(companyId) => <ReconciliationScreen companyId={companyId} />}
    </ForModes>
  );
}
