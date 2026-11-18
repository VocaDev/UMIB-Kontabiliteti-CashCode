import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ReportsScreen } from "@/components/firm/reports";

export const generateMetadata = () => pageMetadata("nav.reports");

export default function ReportsPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.reports" realBooks>
      {(companyId, real) => <ReportsScreen companyId={companyId} real={real} />}
    </ForModes>
  );
}
