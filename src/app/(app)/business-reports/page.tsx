import { pageMetadata } from "@/components/business/i18n";
import { ReportsScreen } from "@/components/business/reports";

export const generateMetadata = () => pageMetadata("nav.reports");

export default function BusinessReportsPage() {
  return <ReportsScreen />;
}
