import { pageMetadata } from "@/components/business/i18n";
import { SalesScreen } from "@/components/business/sales";

export const generateMetadata = () => pageMetadata("nav.sales");

export default function SalesPage() {
  return <SalesScreen />;
}
