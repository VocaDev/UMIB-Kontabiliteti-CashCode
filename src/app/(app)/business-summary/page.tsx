import { pageMetadata } from "@/components/business/i18n";
import { SummaryScreen } from "@/components/business/summary";

// Takes over the placeholder at /business-summary.
export const generateMetadata = () => pageMetadata("nav.summary");

export default function BusinessSummaryPage() {
  return <SummaryScreen />;
}
