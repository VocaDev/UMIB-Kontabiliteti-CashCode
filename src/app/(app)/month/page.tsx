import { pageMetadata } from "@/components/business/i18n";
import { MonthScreen } from "@/components/business/month";

export const generateMetadata = () => pageMetadata("nav.month");

export default function MonthPage() {
  return <MonthScreen />;
}
