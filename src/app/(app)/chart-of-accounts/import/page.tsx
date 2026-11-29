import { ChartImportScreen } from "@/components/io/import-screens";
import { pageMetadata } from "@/components/business/i18n";

export const generateMetadata = () => pageMetadata("io.title.chart_of_accounts");

export default function ChartImportPage() {
  return <ChartImportScreen />;
}
