import { ClientByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";
import { ClientPeriodsScreen } from "@/components/firm/client-month";
import { PeriodsScreen } from "@/components/firm/periods";

export const generateMetadata = () => pageMetadata("nav.periods");

export default function PeriodsPage() {
  return (
    <ClientByMode titleKey="nav.periods" demo={(companyId) => <PeriodsScreen companyId={companyId} />}>
      <ClientPeriodsScreen />
    </ClientByMode>
  );
}
