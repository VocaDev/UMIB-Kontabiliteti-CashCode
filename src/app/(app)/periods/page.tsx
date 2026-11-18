import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { PeriodsScreen } from "@/components/firm/periods";

export const generateMetadata = () => pageMetadata("nav.periods");

export default function PeriodsPage() {
  return (
    <ForModes modes={["firm"]} titleKey="nav.periods">
      {(companyId) => <PeriodsScreen companyId={companyId} />}
    </ForModes>
  );
}
