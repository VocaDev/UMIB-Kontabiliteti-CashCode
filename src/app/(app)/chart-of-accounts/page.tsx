import { ChartScreen } from "@/components/books/chart";
import { ForModes } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.chartOfAccounts");

export default function ChartOfAccountsPage() {
  return (
    <ForModes modes={["business", "firm"]} titleKey="nav.chartOfAccounts" realBooks>
      {(companyId, real) => <ChartScreen companyId={companyId} real={real} />}
    </ForModes>
  );
}
