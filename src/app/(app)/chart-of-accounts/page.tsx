import { ChartScreen, DemoChartScreen } from "@/components/books/chart";
import { BooksByMode } from "@/components/books/shared-url";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("nav.chartOfAccounts");

export default function ChartOfAccountsPage() {
  return (
    <BooksByMode titleKey="nav.chartOfAccounts" demo={(companyId) => <DemoChartScreen companyId={companyId} />}>
      <ChartScreen />
    </BooksByMode>
  );
}
